import { KFA_SYSTEM, LOINC_SYSTEM, SERVICE_REQUEST_CATEGORIES } from "@digitalmedika/satusehat";
import { MODALITIES, PREGNANCY_STATUSES } from "../../../requests/simulator/clinicalTerms";
import type { VisitForm } from "../../../requests/simulator/visitRequest";
import {
  concept,
  HL7,
  toIsoOr,
  KEMKES,
  latest,
  linksTo,
  officialNumber,
  reasonFor,
  references,
  sendFasting,
  snomed,
  type ClinicalContext,
  type People,
} from "./flowContext";

/**
 * Pemeriksaan awal (puasa, hamil, alergi kontras) → permintaan → hasil bacaan → laporan.
 * ImagingStudy tidak dibuat di sini: panduan mewajibkannya dikirim oleh DICOM Router.
 */
export async function sendRadiology(context: ClinicalContext): Promise<string[]> {
  const { client, identity, form, post, examinedAt } = context;
  if (form.radiologies.length === 0) return [];
  const resultIds: string[] = [];
  const { subject, encounter, practitioner } = references(context);
  const { organizationId, registrationNumber } = identity;
  const supportingInfo = await sendPreparation(context);

  for (const [index, row] of form.radiologies.entries()) {
    const number = `${registrationNumber}-R${index + 1}`;
    const code = concept(LOINC_SYSTEM, row.code, row.name);
    const orderedAt = toIsoOr(row.orderedAt, examinedAt);
    const scheduledAt = toIsoOr(row.scheduledAt, latest(orderedAt, examinedAt));
    const serviceRequestId = await post(
      `Permintaan radiologi ${row.code}`,
      "ServiceRequest",
      () => ({
        resourceType: "ServiceRequest" as const,
        identifier: [
          officialNumber(`servicerequest/${organizationId}`, number),
          {
            system: `${KEMKES}/acsn/${organizationId}`,
            use: "usual",
            type: { coding: [{ system: `${HL7}/v2-0203`, code: "ACSN" }] },
            value: number,
          },
        ],
        status: "active" as const,
        intent: "original-order" as const,
        priority: row.priority,
        category: [SERVICE_REQUEST_CATEGORIES.imaging],
        code,
        orderDetail: orderDetail(row),
        subject,
        encounter,
        authoredOn: orderedAt,
        occurrenceDateTime: scheduledAt,
        requester: practitioner,
        performer: [practitioner],
        ...reasonFor(form),
        ...(supportingInfo.length ? { supportingInfo } : {}),
        ...(row.note ? { note: [{ text: row.note }] } : {}),
      }),
      (payload) => client.serviceRequest.create(payload),
      { section: "radiology" }
    );
    if (row.result) {
      const resultAt = toIsoOr(row.resultedAt, latest(context.resultAt, scheduledAt));
      const times = { examinedAt: scheduledAt, resultAt };
      const ids = { serviceRequestId, number };
      resultIds.push(await sendRadiologyReport({ ...context, ...times }, row, ids));
    }
  }
  return resultIds;
}

export type RadiologyReport = Pick<
  VisitForm["radiologies"][number],
  "code" | "name" | "result" | "conclusion" | "imagingStudyId"
>;

/**
 * Expertise dokter: Observation hasil bacaan dan DiagnosticReport yang merujuk gambarnya.
 * Mengembalikan ID Observation-nya.
 */
export async function sendRadiologyReport(
  context: Pick<ClinicalContext, "client" | "encounterId" | "post" | "examinedAt" | "resultAt"> & {
    identity: People;
  },
  row: RadiologyReport,
  { serviceRequestId, number }: { serviceRequestId: string; number: string }
): Promise<string> {
  const { client, identity, post, examinedAt, resultAt } = context;
  const { subject, encounter, practitioner, organization } = references(context);
  const { organizationId } = identity;
  const code = concept(LOINC_SYSTEM, row.code, row.name);
  const basedOn = linksTo("ServiceRequest", [serviceRequestId]);
  const images = linksTo("ImagingStudy", [row.imagingStudyId]);

  const observationId = await post(
    `Hasil radiologi ${row.code}`,
    "Observation",
    () => ({
      resourceType: "Observation" as const,
      identifier: [officialNumber(`observation/${organizationId}`, number)],
      status: "final" as const,
      category: [concept(`${HL7}/observation-category`, "imaging", "Imaging")],
      code,
      subject,
      encounter,
      basedOn,
      ...(images.length ? { derivedFrom: images } : {}),
      effectiveDateTime: examinedAt,
      issued: resultAt,
      performer: [practitioner],
      valueString: row.result,
    }),
    (payload) => client.observation.create(payload),
    { section: "radiology" }
  );
  await post(
    `Laporan radiologi ${row.code}`,
    "DiagnosticReport",
    () => ({
      resourceType: "DiagnosticReport" as const,
      identifier: [officialNumber(`diagnostic/${organizationId}/rad`, number)],
      status: "final" as const,
      category: [concept(`${HL7}/v2-0074`, "RAD", "Radiology")],
      code,
      subject,
      encounter,
      basedOn,
      ...(images.length ? { imagingStudy: images } : {}),
      result: linksTo("Observation", [observationId]),
      effectiveDateTime: examinedAt,
      issued: resultAt,
      performer: [practitioner, organization],
      conclusion: row.conclusion || row.result,
    }),
    (payload) => client.diagnosticReport.create(payload),
    { section: "radiology" }
  );
  return observationId;
}

/** Berlaku untuk semua permintaan radiologi pada kunjungan ini. */
async function sendPreparation(context: ClinicalContext) {
  const { client, identity, form, post, examinedAt } = context;
  const { subject, encounter, practitioner } = references(context);
  const { organizationId, registrationNumber } = identity;
  const { pregnancy, radiologyFasting, contrastAllergy } = form;
  const found: { reference: string }[] = [];

  if (pregnancy) {
    const id = await post(
      "Status kehamilan",
      "Observation",
      () => ({
        resourceType: "Observation" as const,
        status: "final" as const,
        category: [concept(`${HL7}/observation-category`, "survey", "Survey")],
        code: concept(LOINC_SYSTEM, "82810-3", "Pregnancy status"),
        subject,
        encounter,
        performer: [practitioner],
        effectiveDateTime: examinedAt,
        issued: examinedAt,
        valueCodeableConcept: snomed(pregnancy, PREGNANCY_STATUSES[pregnancy]),
      }),
      (payload) => client.observation.create(payload),
      { section: "radiology" }
    );
    found.push(...linksTo("Observation", [id]));
  }
  if (radiologyFasting) {
    const fasted = radiologyFasting === "F";
    const start = fasted ? toIsoOr(form.radiologyFastingStartedAt, examinedAt) : examinedAt;
    const label = fasted ? "Puasa sebelum radiologi" : "Tidak puasa sebelum radiologi";
    const period = { start, end: examinedAt };
    const id = await sendFasting(context, label, radiologyFasting, period, "radiology");
    found.push(...linksTo("Procedure", [id]));
  }
  if (contrastAllergy) {
    const code = concept(KFA_SYSTEM, form.contrastAllergyCode, form.contrastAllergyName);
    // Melekat pada pasien, dan pasien uji dipakai berulang: yang sudah ada tidak dianggap gagal.
    const id = await post(
      "Alergi bahan kontras",
      "AllergyIntolerance",
      () => ({
        resourceType: "AllergyIntolerance" as const,
        identifier: [officialNumber(`allergy/${organizationId}`, `${registrationNumber}-K`)],
        clinicalStatus: concept(
          `${HL7}/allergyintolerance-clinical`,
          contrastAllergy,
          contrastAllergy === "active" ? "Active" : "Inactive"
        ),
        verificationStatus: concept(
          `${HL7}/allergyintolerance-verification`,
          "confirmed",
          "Confirmed"
        ),
        category: ["medication" as const],
        code,
        patient: subject,
        encounter,
        recordedDate: examinedAt,
        recorder: practitioner,
      }),
      (payload) => client.allergyIntolerance.create(payload),
      { skipDuplicate: true, section: "radiology" }
    );
    found.push(...linksTo("AllergyIntolerance", [id]));
  }
  return found;
}

function orderDetail(row: VisitForm["radiologies"][number]) {
  const { modality, aeTitle, contrastCode, contrastName } = row;
  return [
    {
      ...concept("http://dicom.nema.org/resources/ontology/DCM", modality, MODALITIES[modality]),
      text: `Modality Code: ${modality}`,
    },
    ...(aeTitle ? [{ coding: [{ system: `${KEMKES}/ae-title`, display: aeTitle }] }] : []),
    ...(contrastCode ? [concept(KFA_SYSTEM, contrastCode, contrastName)] : []),
  ];
}
