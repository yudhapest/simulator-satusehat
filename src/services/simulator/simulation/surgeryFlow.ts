import { createEncounterProcedureBuilder, LOINC_SYSTEM } from "@digitalmedika/satusehat";
import { SURGERY_SECTIONS } from "../../../requests/simulator/clinicalTerms";
import type { VisitForm } from "../../../requests/simulator/visitRequest";
import {
  concept,
  HL7,
  ICD10,
  linksTo,
  narrative,
  officialNumber,
  reasonFor,
  references,
  snomed,
  toIso,
  type ClinicalContext,
} from "./flowContext";

const ICD9 = "http://hl7.org/fhir/sid/icd-9-cm";
const FIELDS = Object.keys(SURGERY_SECTIONS) as (keyof typeof SURGERY_SECTIONS)[];

/** Laporan operasi dianggap diisi bila salah satu isiannya ada. */
export const hasSurgery = (form: VisitForm) =>
  Boolean(form.surgeryStartedAt || form.surgeryEndedAt || form.surgeryCode) ||
  form.surgeryConditions.length > 0 ||
  FIELDS.some((field) => form[field] !== "");

/**
 * Tindakan operasi (Procedure), komplikasi dan temuannya (Condition), lalu dokumen Laporan Operasi
 * (Composition). Mengembalikan ID Procedure-nya.
 */
export async function sendSurgery(context: ClinicalContext): Promise<string[]> {
  const { client, identity, form, post } = context;
  if (!hasSurgery(form)) return [];
  const { subject, encounter, practitioner, organization } = references(context);
  const section = { section: "procedure" } as const;
  const surgeryPeriod = (): { start: string; end: string } => ({
    start: toIso(form.surgeryStartedAt),
    end: toIso(form.surgeryEndedAt),
  });
  const code = concept(ICD9, form.surgeryCode, form.surgeryName);

  const procedureIds: string[] = [];
  if (form.surgeryCode) {
    procedureIds.push(
      await post(
        `Operasi ${form.surgeryCode}`,
        "Procedure",
        () =>
          createEncounterProcedureBuilder({
            subject,
            encounter,
            procedure: {
              status: "completed",
              category: snomed("387713003", "Surgical procedure"),
              code,
              performedPeriod: surgeryPeriod(),
              performer: [{ actor: practitioner }],
              ...reasonFor(form),
            },
          }).build(),
        (payload) => client.procedure.create(payload),
        section
      )
    );
  }

  const conditionIds = { complication: [] as string[], finding: [] as string[] };
  for (const row of form.surgeryConditions) {
    const label = row.type === "complication" ? "Komplikasi operasi" : "Temuan operasi";
    const id = await post(
      `${label} ${row.code}`,
      "Condition",
      () => ({
        resourceType: "Condition" as const,
        clinicalStatus: concept(`${HL7}/condition-clinical`, "active", "Active"),
        category: [
          concept(`${HL7}/condition-category`, "encounter-diagnosis", "Encounter Diagnosis"),
        ],
        code: concept(ICD10, row.code, row.name),
        subject,
        encounter,
        recordedDate: surgeryPeriod().end,
        recorder: practitioner,
      }),
      (payload) => client.condition.create(payload),
      section
    );
    conditionIds[row.type].push(id);
  }

  const entries: Partial<Record<(typeof FIELDS)[number], { reference: string }[]>> = {
    surgeryName: linksTo("Procedure", procedureIds),
    surgeryComplications: linksTo("Condition", conditionIds.complication),
    surgeryFindings: linksTo("Condition", conditionIds.finding),
  };
  const allergies = context.sent("allergy");
  await post(
    "Laporan operasi",
    "Composition",
    () => ({
      resourceType: "Composition" as const,
      identifier: officialNumber(
        `composition/${identity.organizationId}`,
        `${identity.registrationNumber}-LO`
      ),
      status: "final" as const,
      type: concept(LOINC_SYSTEM, "11504-8", "Surgical operation note"),
      subject,
      encounter,
      date: surgeryPeriod().end,
      author: [practitioner],
      title: "Laporan Operasi",
      attester: [{ mode: "legal" as const, time: surgeryPeriod().end, party: practitioner }],
      custodian: organization,
      event: [{ ...(form.surgeryCode ? { code: [code] } : {}), period: surgeryPeriod() }],
      section: [
        ...(allergies.length
          ? [
              {
                title: "Allergies and Intolerances Section",
                code: concept(LOINC_SYSTEM, "48765-2", "Allergies and adverse reactions Document"),
                entry: allergies,
              },
            ]
          : []),
        ...FIELDS.flatMap((field) => {
          const { title, code: loinc, display } = SURGERY_SECTIONS[field];
          const entry = entries[field] ?? [];
          if (!form[field] && entry.length === 0) return [];
          return [
            {
              title,
              code: concept(LOINC_SYSTEM, loinc, display),
              ...(form[field] ? { text: narrative(form[field]) } : {}),
              ...(entry.length ? { entry } : {}),
            },
          ];
        }),
      ],
    }),
    (payload) => client.composition.create(payload),
    section
  );
  return procedureIds;
}
