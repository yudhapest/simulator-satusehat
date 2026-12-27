import {
  createLaboratoryPanelBuilder,
  LOINC_SYSTEM,
  SNOMED_CT_SYSTEM,
  SERVICE_REQUEST_CATEGORIES,
  UCUM_SYSTEM,
} from "@digitalmedika/satusehat";
import {
  COLLECTION_METHODS,
  COLLECTION_SITES,
  FASTING,
  INTERPRETATIONS,
  LAB_SECTIONS,
  SPECIMENS,
} from "../../../requests/simulator/clinicalTerms";
import type { VisitForm } from "../../../requests/simulator/visitRequest";
import {
  concept,
  HL7,
  toIsoOr,
  latest,
  linksTo,
  officialNumber,
  reasonFor,
  references,
  sendFasting,
  snomed,
  toIso,
  type ClinicalContext,
} from "./flowContext";
import { parseNumber } from "./rowRules";

type LabOrder = VisitForm["labOrders"][number];
type LabResult = VisitForm["labResults"][number];

const EXTENSION = "https://fhir.kemkes.go.id/r4/StructureDefinition";
const milliliters = (value: string) => ({
  value: Number(value),
  unit: "mL",
  system: UCUM_SYSTEM,
  code: "mL",
});

/** Puasa → permintaan → spesimen → hasil → laporan, satu rangkaian per permintaan. */
export async function sendLaboratory(context: ClinicalContext) {
  const { client, identity, form, post, examinedAt } = context;
  const section = { section: "laboratory" } as const;
  const { subject, encounter, practitioner, organization } = references(context);
  const { organizationId, registrationNumber } = identity;
  const performer = [practitioner, organization];
  const fastingIds = await sendLabFasting(context);

  for (const [index, order] of form.labOrders.entries()) {
    const number = `${registrationNumber}-L${index + 1}`;
    const code = concept(LOINC_SYSTEM, order.code, order.name);
    const orderedAt = toIsoOr(order.orderedAt, examinedAt);
    const collectedAt = toIsoOr(order.collectedAt, orderedAt);
    const receivedAt = toIsoOr(order.receivedAt, collectedAt);
    const processedAt = toIsoOr(order.processedAt, receivedAt);
    // Panduan: effective = hasil keluar dari lab, issued = hasil diterima unit pengirim.
    const resultAt = toIsoOr(order.resultedAt, latest(context.resultAt, processedAt));
    const resultReceivedAt = toIsoOr(order.resultReceivedAt, resultAt);
    const fastingId = order.fasting ? fastingIds[order.fasting] : "";
    const panel = createLaboratoryPanelBuilder({
      subject,
      encounter,
      serviceRequest: {
        identifier: [officialNumber(`servicerequest/${organizationId}`, number)],
        status: "active",
        intent: "original-order",
        priority: order.priority,
        category: [SERVICE_REQUEST_CATEGORIES.laboratory],
        code,
        authoredOn: orderedAt,
        occurrenceDateTime: collectedAt,
        requester: practitioner,
        performer: [practitioner],
        ...reasonFor(form),
        ...(fastingId ? { supportingInfo: linksTo("Procedure", [fastingId]) } : {}),
        ...(order.note ? { note: [{ text: order.note }] } : {}),
      },
      specimen: {
        identifier: [officialNumber(`specimen/${organizationId}`, number)],
        status: "available",
        type: snomed(order.specimen, SPECIMENS[order.specimen]),
        receivedTime: receivedAt,
        collection: collection(order, collectedAt, practitioner),
        processing: [
          ...(order.fixedAt
            ? [
                {
                  procedure: snomed("787378005", "Fixation of specimen"),
                  timeDateTime: toIso(order.fixedAt),
                },
              ]
            : []),
          {
            procedure: snomed("9265001", "Specimen processing"),
            timeDateTime: processedAt,
          },
        ],
        ...(order.condition ? { condition: [{ text: order.condition }] } : {}),
        extension: [
          ...(order.transportedAt
            ? [
                {
                  url: `${EXTENSION}/TransportedTime`,
                  valueDateTime: toIsoOr(order.transportedAt, ""),
                },
              ]
            : []),
          { url: `${EXTENSION}/ReceivedPerson`, valueReference: practitioner },
        ],
      },
      observationDefaults: {
        category: [concept(`${HL7}/observation-category`, "laboratory", "Laboratory")],
        effectiveDateTime: resultAt,
        issued: resultReceivedAt,
        performer,
      },
      diagnosticReport: {
        identifier: [officialNumber(`diagnostic/${organizationId}/lab`, number)],
        status: "final",
        category: [concept(`${HL7}/v2-0074`, order.section, LAB_SECTIONS[order.section])],
        code,
        effectiveDateTime: resultAt,
        issued: resultReceivedAt,
        performer,
        ...(order.conclusion ? { conclusion: order.conclusion } : {}),
      },
    });

    const serviceRequestId = await post(
      `Permintaan lab ${order.code}`,
      "ServiceRequest",
      () => panel.buildServiceRequest(),
      (payload) => client.serviceRequest.create(payload),
      section
    );
    const specimenId = await post(
      `Spesimen ${order.code}`,
      "Specimen",
      () => panel.buildSpecimen({ serviceRequestId }),
      (payload) => client.specimen.create(payload),
      section
    );

    const resultIds: string[] = [];
    const coded: ReturnType<typeof concept>[] = [];
    for (const [row, result] of form.labResults.entries()) {
      if (result.orderCode !== order.code) continue;
      const key = String(row);
      if (result.valueCode) coded.push(codedValue(result));
      const id = await post(
        `Hasil lab ${result.code}`,
        "Observation",
        () =>
          panel
            .addObservation(key, {
              identifier: [officialNumber(`observation/${organizationId}`, `${number}-${row + 1}`)],
              status: "final",
              code: concept(LOINC_SYSTEM, result.code, result.name),
              ...labValue(result),
              ...interpretation(result),
              ...referenceRange(result),
            })
            .buildObservation(key, { serviceRequestId, specimenId }),
        (payload) => client.observation.create(payload),
        section
      );
      resultIds.push(id);
    }
    if (resultIds.length === 0) continue;
    await post(
      `Laporan lab ${order.code}`,
      "DiagnosticReport",
      () => ({
        ...panel.buildDiagnosticReport({ serviceRequestId, specimenId, resultIds }),
        ...(coded.length ? { conclusionCode: coded } : {}),
      }),
      (payload) => client.diagnosticReport.create(payload),
      section
    );
  }
}

/** Satu status puasa dipakai bersama oleh semua permintaan yang jawabannya sama. */
async function sendLabFasting(context: ClinicalContext) {
  const { form, examinedAt } = context;
  const ids = { F: "", NF: "" };
  for (const status of ["F", "NF"] as const) {
    const order = form.labOrders.find((row) => row.fasting === status);
    if (!order) continue;
    const end = toIsoOr(order.collectedAt || order.orderedAt, examinedAt);
    const start = status === "F" ? toIsoOr(form.fastingStartedAt, end) : end;
    const label = status === "F" ? "Puasa sebelum lab" : "Tidak puasa sebelum lab";
    ids[status] = await sendFasting(context, label, status, { start, end }, "laboratory");
  }
  return ids;
}

function collection(order: LabOrder, collectedDateTime: string, collector: { reference: string }) {
  return {
    collector,
    collectedDateTime,
    ...(order.volume ? { quantity: milliliters(order.volume) } : {}),
    ...(order.method ? { method: snomed(order.method, COLLECTION_METHODS[order.method]) } : {}),
    ...(order.site ? { bodySite: snomed(order.site, COLLECTION_SITES[order.site]) } : {}),
    ...(order.fasting
      ? {
          fastingStatusCodeableConcept: concept(
            `${HL7}/v2-0916`,
            order.fasting,
            FASTING[order.fasting]
          ),
        }
      : {}),
  };
}

/** Hasil nominal atau ordinal, mis. golongan darah (LOINC LA...) atau +1 (SNOMED CT). */
const codedValue = ({ valueCode, value }: LabResult) =>
  concept(valueCode.startsWith("LA") ? LOINC_SYSTEM : SNOMED_CT_SYSTEM, valueCode, value);

function labValue(result: LabResult) {
  const { value, unit } = result;
  if (result.valueCode) return { valueCodeableConcept: codedValue(result) };
  const number = parseNumber(value);
  if (number === null || !unit) return { valueString: value };
  return { valueQuantity: { value: number, unit, system: UCUM_SYSTEM, code: unit } };
}

function interpretation({ interpretation: code }: LabResult) {
  if (!code) return {};
  const system = `${HL7}/v3-ObservationInterpretation`;
  return { interpretation: [concept(system, code, INTERPRETATIONS[code])] };
}

function referenceRange({ low, high, unit, referenceText }: LabResult) {
  if (!low && !high && !referenceText) return {};
  const limit = (value: string) => ({
    value: Number(value),
    ...(unit ? { unit, system: UCUM_SYSTEM, code: unit } : {}),
  });
  return {
    referenceRange: [
      {
        ...(low ? { low: limit(low) } : {}),
        ...(high ? { high: limit(high) } : {}),
        ...(referenceText ? { text: referenceText } : {}),
      },
    ],
  };
}
