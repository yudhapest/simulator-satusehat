import {
  createEncounterProcedureBuilder,
  LOINC_SYSTEM,
  UCUM_SYSTEM,
} from "@digitalmedika/satusehat";
import {
  EXAM_COMPONENTS,
  PROCEDURE_EXAMS,
  PROCEDURE_REPORT_SECTIONS,
} from "../../../requests/simulator/assessmentTerms";
import { PROCEDURE_CATEGORIES } from "../../../requests/simulator/clinicalTerms";
import type { VisitForm } from "../../../requests/simulator/visitRequest";
import {
  concept,
  toIsoOr,
  linksTo,
  narrative,
  officialNumber,
  reasonFor,
  references,
  snomed,
  term,
  TERMINOLOGY,
  type ClinicalContext,
  type ResumeSection,
} from "./flowContext";
import { EXAM, sendObservation } from "./screeningFlow";
import { hasSurgery } from "./surgeryFlow";

const ICD9 = "http://hl7.org/fhir/sid/icd-9-cm";
const DIAGNOSTIC = "103693007";
type Row = VisitForm["procedures"][number];

/** Sudah dikirim bersama Laporan Operasi, lengkap dengan jamnya. */
const isSurgery = (form: VisitForm, row: Row) => row.code === form.surgeryCode && hasSurgery(form);

function performedPeriod(row: Row, examinedAt: string) {
  const start = toIsoOr(row.startedAt, examinedAt);
  return { start, end: toIsoOr(row.endedAt, start) };
}

/** Permintaan → tindakan → hasilnya, satu rangkaian per tindakan, lalu Laporan Tindakan. */
export async function sendProcedures(context: ClinicalContext): Promise<string[]> {
  const { client, identity, form, post, examinedAt } = context;
  const { subject, encounter, practitioner } = references(context);
  const section = { section: "procedure" } as const;
  const ids: string[] = [];
  for (const [index, row] of form.procedures.entries()) {
    if (isSurgery(form, row)) continue;
    const period = performedPeriod(row, examinedAt);
    const code = concept(ICD9, row.code, row.name);
    const category = snomed(row.category, PROCEDURE_CATEGORIES[row.category]);
    const note = row.note ? { note: [{ text: row.note }] } : {};
    const reason = reasonFor(form);

    const requestId = await post(
      `Permintaan tindakan ${row.code}`,
      "ServiceRequest",
      () => ({
        resourceType: "ServiceRequest" as const,
        identifier: [
          officialNumber(
            `servicerequest/${identity.organizationId}`,
            `${identity.registrationNumber}-P${index + 1}`
          ),
        ],
        status: "active" as const,
        intent: "original-order" as const,
        priority: row.priority,
        category: [
          row.category === DIAGNOSTIC
            ? concept(TERMINOLOGY, "TK000028", "Diagnostic procedure")
            : category,
        ],
        code,
        subject,
        encounter,
        authoredOn: toIsoOr(row.orderedAt, examinedAt),
        occurrenceDateTime: period.start,
        requester: practitioner,
        performer: [practitioner],
        ...reason,
        ...note,
      }),
      (payload) => client.serviceRequest.create(payload)
    );
    const basedOn = linksTo("ServiceRequest", [requestId]);
    const id = await post(
      `Tindakan ${row.code}`,
      "Procedure",
      () => ({
        ...createEncounterProcedureBuilder({
          subject,
          encounter,
          procedure: {
            status: "completed",
            category,
            code,
            performedPeriod: period,
            performer: [{ actor: practitioner }],
          },
        }).build(),
        basedOn,
        ...reason,
        ...note,
      }),
      (payload) => client.procedure.create(payload),
      section
    );
    ids.push(id);
    await sendProcedureResult(context, row, {
      basedOn,
      partOf: linksTo("Procedure", [id]),
      at: period.end,
    });
    if (row.code === form.procedureReportCode) await sendProcedureReport(context, row, id);
  }
  return ids;
}

/** Hasil EKG atau ekokardiografi. */
async function sendProcedureResult(
  context: ClinicalContext,
  row: Row,
  links: { basedOn: { reference: string }[]; partOf: { reference: string }[]; at: string }
) {
  const { form } = context;
  if (!row.exam) return;
  const { basedOn, partOf, at } = links;
  const component = form.procedureResults.flatMap(({ procedureCode, component: key, value }) => {
    if (procedureCode !== row.code) return [];
    const item = EXAM_COMPONENTS[key];
    const unit = "unit" in item ? item.unit : "";
    return [
      {
        code: term(item),
        ...(unit
          ? { valueQuantity: { value: Number(value), unit, system: UCUM_SYSTEM, code: unit } }
          : { valueBoolean: value === "yes" }),
      },
    ];
  });
  const exam = PROCEDURE_EXAMS[row.exam];
  await sendObservation(
    context,
    `Hasil ${exam.label}`,
    {
      category: EXAM,
      code: term(exam),
      basedOn,
      partOf,
      effectiveDateTime: at,
      issued: at,
      ...(component.length ? { component } : {}),
      ...(row.result ? { valueString: row.result } : {}),
    },
    "procedure"
  );
}

/** Bagian laporan yang datanya sudah dikirim sebagai resource, jadi ikut dirujuk. */
const LINKED: Partial<Record<keyof typeof PROCEDURE_REPORT_SECTIONS, ResumeSection>> = {
  complaint: "chiefComplaint",
  familyHistory: "familyHistory",
  pastHistory: "pastIllness",
  presentIllness: "presentIllness",
  medication: "medicationHistory",
};

/** Dokumen Laporan Tindakan (Composition), untuk tindakan yang bukan operasi. */
async function sendProcedureReport(context: ClinicalContext, row: Row, procedureId: string) {
  const { client, identity, form, post, examinedAt, sent } = context;
  const { subject, encounter, practitioner, organization } = references(context);
  const period = performedPeriod(row, examinedAt);
  const texts = new Map(form.procedureReport.map((item) => [item.section, item.text]));
  const allergies = sent("allergy");
  const keys = Object.keys(PROCEDURE_REPORT_SECTIONS) as (keyof typeof PROCEDURE_REPORT_SECTIONS)[];
  await post(
    "Laporan tindakan",
    "Composition",
    () => ({
      resourceType: "Composition" as const,
      identifier: officialNumber(
        `composition/${identity.organizationId}`,
        `${identity.registrationNumber}-LT`
      ),
      status: "final" as const,
      type: concept(LOINC_SYSTEM, "28570-0", "Procedure note"),
      subject,
      encounter,
      date: period.end,
      author: [practitioner],
      title: "Laporan Tindakan",
      attester: [{ mode: "legal" as const, time: period.end, party: practitioner }],
      custodian: organization,
      event: [{ code: [concept(ICD9, row.code, row.name)], period }],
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
        ...keys.flatMap((key) => {
          const { title, code, display } = PROCEDURE_REPORT_SECTIONS[key];
          const text = texts.get(key);
          const section = LINKED[key];
          const entry =
            key === "procedures"
              ? linksTo("Procedure", [procedureId])
              : text && section
                ? sent(section)
                : [];
          if (!text && entry.length === 0) return [];
          return [
            {
              title,
              code: concept(LOINC_SYSTEM, code, display),
              ...(text ? { text: narrative(text) } : {}),
              ...(entry.length ? { entry } : {}),
            },
          ];
        }),
      ],
    }),
    (payload) => client.composition.create(payload),
    { section: "procedure" }
  );
}
