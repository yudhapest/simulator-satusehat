import { LOINC_SYSTEM, UCUM_SYSTEM } from "@digitalmedika/satusehat";
import {
  GOAL_ACHIEVEMENTS,
  NUTRITION_GROUPS,
  NUTRITION_RISKS,
  OTHER_PSYCHOLOGICAL,
  PSYCHOLOGICAL_STATUSES,
  RISK_TYPES,
  SCREENING_OBSERVATIONS,
  SCREENING_QUESTIONNAIRES,
  type ScreeningGroup,
} from "../../../requests/simulator/assessmentTerms";
import type { VisitForm } from "../../../requests/simulator/visitRequest";
import {
  CLINICAL_TERM,
  concept,
  HL7,
  linksTo,
  officialNumber,
  references,
  snomed,
  term,
  TERMINOLOGY,
  toIso,
  type ClinicalContext,
} from "./flowContext";
import { EXAM, score, sendObservation, SURVEY } from "./screeningFlow";

const NORMAL = snomed("17621005", "Normal");
const conditionClinical = (code: string, display: string) =>
  concept(`${HL7}/condition-clinical`, code, display);

/** Jawaban skrining yang sudah diisi; kuncinya nomor pertanyaan. */
export const screeningAnswers = (form: VisitForm) =>
  new Map(
    form.screeningAnswers.flatMap(({ question, answer }) =>
      answer ? [[question, answer === "yes"] as const] : []
    )
  );

/** Skrining IGD: dekubitus, batuk, gizi, dan gejala saluran cerna. */
export async function sendScreeningTools(context: ClinicalContext) {
  const { form } = context;
  if (form.visitType !== "igd") return;
  const answers = screeningAnswers(form);
  const nortonId = form.nortonScore
    ? await sendObservation(
        context,
        "Skala Norton",
        {
          category: SURVEY,
          code: concept(LOINC_SYSTEM, "75249-3", "Norton scale total score"),
          valueQuantity: score(Number(form.nortonScore)),
        },
        "screeningTool"
      )
    : "";
  for (const [key, item] of Object.entries(SCREENING_OBSERVATIONS)) {
    const answer = answers.get(key);
    if (answer === undefined) continue;
    const members = key === "sign.decubitus" ? linksTo("Observation", [nortonId]) : [];
    await sendObservation(
      context,
      item.label,
      {
        category: item.category === "exam" ? EXAM : SURVEY,
        code: term(item),
        valueBoolean: answer,
        ...(members.length ? { hasMember: members } : {}),
      },
      "screeningTool"
    );
  }
  if (answers.has("cough.1")) await sendQuestionnaire(context, "cough", answers);
  for (const group of NUTRITION_GROUPS) {
    if (!answers.has(`${group}.1`)) continue;
    const resultId = form.nutritionScore ? await sendNutritionScore(context) : "";
    await sendQuestionnaire(context, group, answers, resultId);
  }
}

function sendNutritionScore(context: ClinicalContext) {
  const { nutritionScore, nutritionRisk } = context.form;
  return sendObservation(
    context,
    "Hasil skrining gizi",
    {
      category: EXAM,
      code: concept(CLINICAL_TERM, "OC000184", "Hasil skrining risiko malnutrisi"),
      valueQuantity: score(Number(nutritionScore)),
      ...(nutritionRisk
        ? {
            interpretation: [concept(CLINICAL_TERM, nutritionRisk, NUTRITION_RISKS[nutritionRisk])],
          }
        : {}),
    },
    "screeningTool"
  );
}

async function sendQuestionnaire(
  context: ClinicalContext,
  group: ScreeningGroup,
  answers: Map<string, boolean>,
  resultId = ""
) {
  const { client, form, identity, post, examinedAt, sent } = context;
  const { subject, encounter, practitioner } = references(context);
  const { label, questionnaire, questions } = SCREENING_QUESTIONNAIRES[group];
  const list = Object.entries(questions);
  /** Pertanyaan lanjutan bila jawabannya Ya. */
  const detail = (question: string) => {
    const history = (
      section: "presentIllness" | "medicationHistory",
      linkId: string,
      text: string
    ) =>
      sent(section)
        .slice(0, 1)
        .map((valueReference) => ({ linkId, text, answer: [{ valueReference }] }));
    if (question === "cough.1") return history("presentIllness", "1.1", "Jika ya, Riwayat Demam");
    if (question === "cough.4") {
      return history("medicationHistory", "4.1", "Jika ya, Riwayat Pengobatan");
    }
    if (question !== "adult.1" || !form.weightLoss) return [];
    return [
      {
        linkId: "1.1",
        text: "Jika ada, berapa kg penurunan berat badan yang hilang?",
        answer: [
          {
            valueQuantity: {
              value: Number(form.weightLoss),
              unit: "kg",
              system: UCUM_SYSTEM,
              code: "kg",
            },
          },
        ],
      },
    ];
  };
  const answer = (question: string) => {
    const yes = answers.get(question) === true;
    const item = yes ? detail(question) : [];
    const value =
      question === "adult.1" && yes
        ? { valueCoding: { system: CLINICAL_TERM, code: "QRI000003", display: "Ada" } }
        : { valueBoolean: yes };
    return [{ ...value, ...(item.length ? { item } : {}) }];
  };
  await post(
    label,
    "QuestionnaireResponse",
    () => ({
      resourceType: "QuestionnaireResponse" as const,
      identifier: officialNumber(
        `QuestionnaireResponse/${identity.organizationId}`,
        `${identity.registrationNumber}-${questionnaire}`
      ),
      questionnaire: `https://fhir.kemkes.go.id/Questionnaire/${questionnaire}`,
      status: "completed" as const,
      subject,
      encounter,
      authored: examinedAt,
      author: practitioner,
      source: { reference: subject.reference },
      item: [
        ...list.map(([question, text], index) => ({
          linkId: String(index + 1),
          text,
          answer: answer(question),
        })),
        ...(resultId
          ? [
              {
                linkId: String(list.length + 1),
                text: "Hasil Skrining Risiko Malnutrisi",
                answer: linksTo("Observation", [resultId]).map((valueReference) => ({
                  valueReference,
                })),
              },
            ]
          : []),
      ],
    }),
    (payload) => client.questionnaireResponse.create(payload),
    { section: "screeningTool" }
  );
}

/** Pemeriksaan fungsional: status psikologis, dan skor ADL untuk rawat inap. */
export async function sendFunctional(context: ClinicalContext) {
  const { form } = context;
  const { psychological, psychologicalNote } = form;
  if (psychological) {
    const note = psychological === OTHER_PSYCHOLOGICAL && psychologicalNote;
    await sendObservation(
      context,
      "Status psikologis",
      {
        category: SURVEY,
        code: concept(LOINC_SYSTEM, "8693-4", "Mental Status"),
        valueCodeableConcept: {
          ...snomed(psychological, PSYCHOLOGICAL_STATUSES[psychological]),
          ...(note ? { text: note } : {}),
        },
      },
      "psychological"
    );
  }
  if (form.adlScore && form.visitType === "ranap") {
    await sendObservation(
      context,
      "Skor ADL",
      {
        category: SURVEY,
        code: snomed(
          "715823002",
          "World Health Organization Disability Assessment Schedule 2.0 score"
        ),
        valueQuantity: score(Number(form.adlScore)),
      },
      "dailyLiving"
    );
  }
}

/** Riwayat perjalanan penyakit; di resume medis masuk bagian Perencanaan Perawatan. */
export async function sendIllnessCourse(context: ClinicalContext) {
  const { client, form, post, examinedAt } = context;
  const { subject, encounter, practitioner } = references(context);
  if (!form.illnessCourse) return;
  await post(
    "Riwayat perjalanan penyakit",
    "ClinicalImpression",
    () => ({
      resourceType: "ClinicalImpression" as const,
      status: "completed" as const,
      code: snomed("312850006", "History of disorder"),
      subject,
      encounter,
      effectiveDateTime: examinedAt,
      date: examinedAt,
      assessor: practitioner,
      summary: form.illnessCourse,
    }),
    (payload) => client.clinicalImpression.create(payload),
    { section: "carePlan" }
  );
}

/** Tujuan perawatan. Mengembalikan pengirim perkembangannya, dipakai menjelang pulang. */
export async function sendGoal(
  context: ClinicalContext,
  chiefComplaintId: string
): Promise<() => Promise<void>> {
  const { client, form, post, put } = context;
  const { subject, practitioner } = references(context);
  if (!form.goal) return async () => {};
  const addresses = linksTo("Condition", [chiefComplaintId]);
  const goal = {
    resourceType: "Goal" as const,
    category: [concept(`${HL7}/goal-category`, "nursing", "Nursing")],
    description: { text: form.goal },
    subject,
    ...(form.goalTargets.length
      ? {
          target: form.goalTargets.map(({ code, name, dueDate }) => ({
            measure: concept(LOINC_SYSTEM, code, name),
            detailCodeableConcept: NORMAL,
            ...(dueDate ? { dueDate } : {}),
          })),
        }
      : {}),
    expressedBy: practitioner,
    ...(addresses.length ? { addresses } : {}),
  };
  const id = await post(
    "Tujuan perawatan",
    "Goal",
    () => ({
      ...goal,
      lifecycleStatus: "planned" as const,
      statusDate: form.inProgressAt.slice(0, 10),
    }),
    (payload) => client.goal.create(payload),
    { section: "carePlan" }
  );
  return async () => {
    const { goalAchievement } = form;
    if (!goalAchievement || !id) return;
    const ended = goalAchievement === "achieved" || goalAchievement === "not-achieved";
    await put(
      "Perkembangan tujuan perawatan",
      "Goal",
      () => ({
        ...goal,
        id,
        lifecycleStatus: ended ? ("completed" as const) : ("active" as const),
        achievementStatus: concept(
          `${HL7}/goal-achievement`,
          goalAchievement,
          GOAL_ACHIEVEMENTS[goalAchievement]
        ),
        statusDate: form.finishedAt.slice(0, 10),
        // Contoh resmi hanya menyebut kode hasil untuk tujuan yang sedang berjalan.
        ...(goalAchievement === "in-progress"
          ? { outcomeCode: [snomed("706907002", "Some progress toward goal")] }
          : {}),
      }),
      (payload) => client.goal.update({ id, body: payload })
    );
  };
}

/** Kondisi harian rawat inap: dicatat saat muncul, lalu diperbarui saat hilang. */
export async function sendDailyConditions(context: ClinicalContext) {
  const { client, form, post, put } = context;
  const { subject, encounter, practitioner } = references(context);
  if (form.visitType !== "ranap") return;
  for (const row of form.dailyConditions) {
    const build = () => {
      const onset = toIso(row.onsetAt);
      return {
        resourceType: "Condition" as const,
        category: [
          concept(`${HL7}/condition-category`, "encounter-diagnosis", "Encounter Diagnosis"),
        ],
        code: snomed(row.code, row.name),
        subject,
        encounter,
        onsetDateTime: onset,
        recordedDate: onset,
        recorder: practitioner,
      };
    };
    const note = (text: string) => (text ? { note: [{ text }] } : {});
    const id = await post(
      `Kondisi harian ${row.code}`,
      "Condition",
      () => ({
        ...build(),
        clinicalStatus: conditionClinical("active", "Active"),
        ...note(row.note),
      }),
      (payload) => client.condition.create(payload)
    );
    if (!row.resolvedAt || !id) continue;
    await put(
      `Kondisi harian ${row.code} hilang`,
      "Condition",
      () => ({
        ...build(),
        id,
        clinicalStatus: conditionClinical("resolved", "Resolved"),
        abatementDateTime: toIso(row.resolvedAt),
        ...note(row.resolvedNote || row.note),
      }),
      (payload) => client.condition.update({ id, body: payload })
    );
  }
}

/** Hasil penunjang yang menjadi dasar rasional klinis dan prognosis. */
export function supportingResults(context: ClinicalContext, radiologyIds: string[]) {
  const labs = context
    .sent("laboratory")
    .filter(({ reference }) => reference.startsWith("Observation/"))
    .map((link) => ({ ...link, display: "Hasil Pemeriksaan Penunjang Laboratorium" }));
  const images = linksTo("Observation", radiologyIds).map((link) => ({
    ...link,
    display: "Hasil Pemeriksaan Penunjang Radiologi",
  }));
  return [...labs, ...images];
}

/**
 * Rasional klinis, dirujuk oleh diagnosis (Condition.stage.assessment). Diagnosis dan risikonya baru
 * ada setelahnya, jadi dilengkapi lewat PUT. Contoh resmi memakai PATCH "add"; hasilnya sama.
 */
export async function sendRationale(context: ClinicalContext, radiologyIds: string[]) {
  const { client, form, post, put, resultAt } = context;
  const { subject, encounter, practitioner } = references(context);
  const item = supportingResults(context, radiologyIds);
  const rationale = {
    resourceType: "ClinicalImpression" as const,
    status: "completed" as const,
    code: concept(TERMINOLOGY, "TK000056", "Rasional Klinis"),
    subject,
    encounter,
    effectiveDateTime: resultAt,
    date: resultAt,
    assessor: practitioner,
    ...(item.length
      ? { investigation: [{ code: snomed("271336007", "Examination / signs"), item }] }
      : {}),
    summary: form.clinicalRationale,
  };
  const id = form.clinicalRationale
    ? await post(
        "Rasional klinis",
        "ClinicalImpression",
        () => rationale,
        (payload) => client.clinicalImpression.create(payload),
        { section: "rationale" }
      )
    : "";
  const complete = async (diagnosisIds: string[], riskId: string) => {
    const problem = linksTo("Condition", diagnosisIds);
    const prognosisReference = linksTo("RiskAssessment", [riskId]);
    if (!id || problem.length + prognosisReference.length === 0) return;
    await put(
      "Rasional klinis dilengkapi",
      "ClinicalImpression",
      () => ({
        ...rationale,
        id,
        ...(problem.length ? { problem } : {}),
        ...(prognosisReference.length ? { prognosisReference } : {}),
      }),
      (payload) => client.clinicalImpression.update({ id, body: payload })
    );
  };
  return { id, complete };
}

export async function sendRisk(
  context: ClinicalContext,
  { diagnosisId, chiefComplaintId }: { diagnosisId: string; chiefComplaintId: string }
): Promise<string> {
  const { client, form, post, resultAt } = context;
  const { subject, encounter, practitioner } = references(context);
  const { riskType, riskProbability, riskMitigation } = form;
  if (!riskType) return "";
  const [condition] = linksTo("Condition", [diagnosisId]);
  const reasonReference = linksTo("Condition", [chiefComplaintId]);
  return post(
    "Penilaian risiko",
    "RiskAssessment",
    () => ({
      resourceType: "RiskAssessment" as const,
      status: "final" as const,
      code: snomed(riskType, RISK_TYPES[riskType]),
      subject,
      encounter,
      occurrenceDateTime: resultAt,
      performer: practitioner,
      ...(condition ? { condition } : {}),
      ...(reasonReference.length ? { reasonReference } : {}),
      prediction: [
        {
          outcome: snomed(form.riskOutcomeCode, form.riskOutcomeName),
          ...(riskProbability ? { probabilityDecimal: Number(riskProbability) / 100 } : {}),
        },
      ],
      ...(riskMitigation ? { mitigation: riskMitigation } : {}),
    }),
    (payload) => client.riskAssessment.create(payload),
    { section: "risk" }
  );
}
