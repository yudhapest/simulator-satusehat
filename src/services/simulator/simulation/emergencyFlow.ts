import { createEmergencyTriageBuilder, LOINC_SYSTEM } from "@digitalmedika/satusehat";
import {
  concept,
  linksTo,
  references,
  snomed,
  TERMINOLOGY,
  toIso,
  type CareResult,
  type ClinicalContext,
} from "./flowContext";

export interface TriageResult {
  arrivalIds: string[];
  levelId: string;
  assessmentIds: string[];
  procedureId: string;
}

type TriageContext = Pick<ClinicalContext, "client" | "identity" | "form" | "encounterId" | "post">;

/** Data triase IGD, dikirim setelah status triaged. */
export async function sendTriage(context: TriageContext): Promise<TriageResult> {
  const { client, form, post } = context;
  const { subject, encounter, practitioner } = references(context);
  const triagedAt = toIso(form.triagedAt);
  const triage = createEmergencyTriageBuilder({
    subject,
    encounter,
    performer: practitioner,
    effectiveDateTime: triagedAt,
  });
  const send = (label: string, build: () => ReturnType<typeof triage.buildAbcde>) =>
    post(label, "Observation", build, (body) => client.observation.create(body), {
      section: "triage",
    });
  const { arrivalTransport, referralLetter, triageLevel, triageCategory } = form;
  const { airway, breathing, circulation, disability, exposure } = form;
  const abcde = { airway, breathing, circulation, disability, exposure };

  const result: TriageResult = { arrivalIds: [], levelId: "", assessmentIds: [], procedureId: "" };
  if (arrivalTransport) {
    const note = form.arrivalTransportNote || undefined;
    result.arrivalIds.push(
      await send("Sarana kedatangan", () => triage.buildArrivalTransport(arrivalTransport, note))
    );
  }
  if (referralLetter) {
    result.arrivalIds.push(
      await send("Surat pengantar rujukan", () =>
        triage.buildReferralLetter(referralLetter === "yes")
      )
    );
  }
  if (triageLevel) {
    result.levelId = await send("Kondisi pasien tiba", () => triage.buildTriageLevel(triageLevel));
  }
  let abcdeId = "";
  if (Object.values(abcde).some(Boolean)) {
    abcdeId = await send("Penilaian ABCDE", () => triage.buildAbcde(abcde));
    result.assessmentIds.push(abcdeId);
  }
  if (triageCategory) {
    result.assessmentIds.push(
      await send("Kategori triase", () => ({
        ...triage.buildTriageCategory(triageCategory),
        ...(abcdeId ? { derivedFrom: linksTo("Observation", [abcdeId]) } : {}),
      }))
    );
  }
  result.procedureId = await post(
    "Prosedur triase",
    "Procedure",
    () => ({
      resourceType: "Procedure" as const,
      status: "completed" as const,
      category: concept(TERMINOLOGY, "TK000028", "Diagnostic procedure"),
      code: snomed("225390008", "Triage"),
      subject,
      encounter,
      performedPeriod: { start: triagedAt, end: triagedAt },
      performer: [{ actor: practitioner }],
    }),
    (payload) => client.procedure.create(payload),
    { section: "triage" }
  );
  return result;
}

/** Dokumen Triase IGD: Composition yang merangkum resource yang sudah dikirim. */
export async function sendTriageDocument(
  context: ClinicalContext,
  triage: TriageResult,
  care: CareResult
) {
  const { client, form, post, resultAt } = context;
  const { subject, encounter, practitioner, organization } = references(context);
  const section = (title: string, code: string, display: string, entry: { reference: string }[]) =>
    entry.length ? [{ title, code: concept(LOINC_SYSTEM, code, display), entry }] : [];
  await post(
    "Dokumen triase",
    "Composition",
    () => ({
      resourceType: "Composition" as const,
      status: "final" as const,
      type: concept(LOINC_SYSTEM, "75500-9", "Triage note"),
      subject: { reference: subject.reference },
      encounter,
      date: resultAt,
      author: [practitioner],
      title: "Dokumen Triase IGD",
      custodian: organization,
      section: [
        ...section("Identitas & Kedatangan", "11459-5", "Mode of arrival", [
          { reference: subject.reference },
          encounter,
          ...linksTo("Observation", triage.arrivalIds),
        ]),
        ...section(
          "Keluhan Utama",
          "10154-3",
          "Chief complaint",
          linksTo("Condition", [care.chiefComplaintId])
        ),
        ...section("Penilaian ABCDE", "51848-0", "Assessments", [
          ...linksTo("Observation", triage.assessmentIds),
          ...linksTo("Procedure", [triage.procedureId]),
        ]),
        ...section(
          "Tanda Vital",
          "8716-3",
          "Vital signs",
          linksTo("Observation", care.exam.vitalIds)
        ),
        ...section(
          "Tingkat Kesadaran, Nyeri, Risiko Jatuh, dan Triase",
          "11283-9",
          "Acuity assessment",
          linksTo("Observation", [care.exam.consciousnessId, ...care.screeningIds, triage.levelId])
        ),
        ...section(
          "Tindakan Awal",
          "47519-4",
          "Procedures and interventions",
          linksTo("Procedure", care.procedureIds)
        ),
        ...section(
          "Obat / Cairan Diberikan",
          "18610-6",
          "Medications administered",
          linksTo("MedicationAdministration", care.administrationIds)
        ),
        ...(form.status === "finished"
          ? section("Rencana / Disposisi IGD", "11302-7", "ED disposition", [
              ...context
                .sent("followUp")
                .filter(({ reference }) => reference.startsWith("CarePlan/")),
              encounter,
            ])
          : []),
      ],
    }),
    (payload) => client.composition.create(payload)
  );
}
