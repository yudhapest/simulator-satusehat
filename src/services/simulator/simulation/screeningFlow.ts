import { LOINC_SYSTEM, UCUM_SYSTEM } from "@digitalmedika/satusehat";
import { FALL_SCALES, NIPS_ITEMS, PAIN_SCALES } from "../../../requests/simulator/clinicalTerms";
import type { VisitForm } from "../../../requests/simulator/visitRequest";
import {
  CLINICAL_TERM,
  concept,
  HL7,
  linksTo,
  references,
  snomed,
  term,
  type ClinicalContext,
  type ResumeSection,
} from "./flowContext";

export const SURVEY = [concept(`${HL7}/observation-category`, "survey", "Survey")];
export const EXAM = [concept(`${HL7}/observation-category`, "exam", "Exam")];
const DURATION_UNITS = { min: "menit", h: "jam", d: "hari" };

/** Nyeri dan risiko jatuh. Mengembalikan ID Observation-nya. */
export async function sendScreening(context: ClinicalContext): Promise<string[]> {
  return [...(await sendPain(context)), ...(await sendFallRisk(context))];
}

async function sendPain(context: ClinicalContext): Promise<string[]> {
  const { form } = context;
  if (!form.pain) return [];
  const scaleIds = form.pain === "yes" && form.painScale ? [await sendPainScale(context)] : [];
  const { painDuration, painDurationUnit } = form;
  const component = [
    ...(form.painCause
      ? [
          {
            code: concept(CLINICAL_TERM, "OC000023", "Penyebab nyeri"),
            valueString: form.painCause,
          },
        ]
      : []),
    ...(painDuration
      ? [
          {
            code: concept(LOINC_SYSTEM, "38207-7", "Pain duration"),
            valueQuantity: {
              value: Number(painDuration),
              unit: DURATION_UNITS[painDurationUnit],
              system: UCUM_SYSTEM,
              code: painDurationUnit,
            },
          },
        ]
      : []),
    ...(form.painFrequency
      ? [
          {
            code: snomed("700469003", "Frequency of pain symptom"),
            valueString: form.painFrequency,
          },
        ]
      : []),
  ];
  const painId = await sendObservation(context, "Nyeri", {
    category: SURVEY,
    code: snomed("22253000", "Pain"),
    valueBoolean: form.pain === "yes",
    ...(form.pain === "yes" && form.painLocation ? { bodySite: { text: form.painLocation } } : {}),
    ...(form.pain === "yes" && component.length ? { component } : {}),
    ...(scaleIds.length ? { hasMember: linksTo("Observation", scaleIds) } : {}),
  });
  return [...scaleIds, painId];
}

function sendPainScale(context: ClinicalContext): Promise<string> {
  const { form } = context;
  const scale = PAIN_SCALES[form.painScale || "nrs"];
  const code = term(scale);
  if (form.painScale !== "nips") {
    return sendObservation(context, "Skala nyeri", {
      category: SURVEY,
      code,
      valueInteger: Number(form.painScore),
    });
  }
  const answers = nipsAnswers(form);
  const total = answers.reduce((sum, { score }) => sum + score, 0);
  return sendObservation(context, "Skala nyeri NIPS", {
    category: SURVEY,
    code,
    valueBoolean: true,
    interpretation: [nipsLevel(total)],
    component: [
      ...answers.map(({ item, answer, display }) => ({
        code: concept(LOINC_SYSTEM, item.code, item.display),
        valueCodeableConcept: concept(LOINC_SYSTEM, answer, display),
      })),
      {
        code: concept(LOINC_SYSTEM, "98012-8", "Total score NIPS"),
        valueQuantity: score(total),
      },
    ],
  });
}

const nipsLevel = (total: number) => {
  if (total > 4) return snomed("76948002", "Severe pain");
  if (total > 2) return concept(CLINICAL_TERM, "OI000020", "Mild to Moderate Pain");
  return concept(CLINICAL_TERM, "OI000019", "Mild to No Pain");
};

/** Jawaban NIPS yang sudah diisi, beserta nilainya. */
export function nipsAnswers(form: VisitForm) {
  return (Object.keys(NIPS_ITEMS) as (keyof typeof NIPS_ITEMS)[]).flatMap((field) => {
    const item = NIPS_ITEMS[field];
    const answers: Record<string, { display: string; score: number }> = item.answers;
    const chosen = answers[form[field]];
    return chosen ? [{ item, answer: form[field], ...chosen }] : [];
  });
}

async function sendFallRisk(context: ClinicalContext): Promise<string[]> {
  const { fallScale, fallScore } = context.form;
  if (!fallScale) return [];
  const scale = FALL_SCALES[fallScale];
  const total = Number(fallScore);
  const level = scale.levels.find(({ from }) => total >= from);
  const id = await sendObservation(context, "Risiko jatuh", {
    category: EXAM,
    code: term(scale),
    valueQuantity: score(total),
    ...(level ? { interpretation: [concept(CLINICAL_TERM, level.code, level.display)] } : {}),
  });
  return [id];
}

export const score = (value: number) => ({
  value,
  unit: "{score}",
  system: UCUM_SYSTEM,
  code: "{score}",
});

type ObservationInput = Parameters<ClinicalContext["client"]["observation"]["create"]>[0];

export function sendObservation(
  context: ClinicalContext,
  label: string,
  body: Pick<ObservationInput, "category" | "code"> & Partial<ObservationInput>,
  section: ResumeSection = "screening"
): Promise<string> {
  const { client, post, examinedAt } = context;
  const { subject, encounter, practitioner } = references(context);
  return post(
    label,
    "Observation",
    () => ({
      resourceType: "Observation" as const,
      status: "final" as const,
      effectiveDateTime: examinedAt,
      issued: examinedAt,
      ...body,
      subject,
      encounter,
      performer: [practitioner],
    }),
    (payload) => client.observation.create(payload),
    { section }
  );
}
