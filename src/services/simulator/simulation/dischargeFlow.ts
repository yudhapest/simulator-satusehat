import {
  createEncounterProcedureBuilder,
  INPATIENT_ADMISSION_ORDER,
  SNOMED_CT_SYSTEM,
} from "@digitalmedika/satusehat";
import {
  DISCHARGE_CONDITIONS,
  DISCHARGE_CRITERIA,
  EDUCATIONS,
  FOLLOW_UPS,
  PROGNOSES,
} from "../../../requests/simulator/clinicalTerms";
import { supportingResults } from "./assessmentFlow";
import { sendDeviceHandovers } from "./deviceFlow";
import {
  CLINICAL_TERM,
  concept,
  HL7,
  ICD10,
  linksTo,
  officialNumber,
  reasonFor,
  references,
  snomed,
  TERMINOLOGY,
  type CareResult,
  type ClinicalContext,
} from "./flowContext";
import { sendDispenses } from "./pharmacyFlow";

const CARE_PLAN_CATEGORIES = {
  rajal: snomed("736271009", "Outpatient care plan"),
  igd: concept(TERMINOLOGY, "TK000068", "Emergency care plan"),
  ranap: snomed("736353004", "Inpatient care plan"),
};

/** Rencana rawat dan instruksi medik, dibuat saat pasien mulai dilayani. */
export async function sendCarePlans(context: ClinicalContext) {
  const { form, examinedAt } = context;
  const category = CARE_PLAN_CATEGORIES[form.visitType];
  if (form.carePlan) {
    await sendCarePlan(
      context,
      "Rencana Rawat Pasien",
      category,
      form.carePlan,
      examinedAt,
      "carePlan"
    );
  }
  if (form.medicalInstruction) {
    const title = "Instruksi Medik dan Keperawatan Pasien";
    await sendCarePlan(context, title, category, form.medicalInstruction, examinedAt, "carePlan");
  }
}

/**
 * Menjelang pulang: penyerahan obat, edukasi, alkes, prognosis, rencana pemulangan, tindak lanjut,
 * dan kondisi pulang.
 */
export async function sendDischarge(
  context: ClinicalContext,
  care: CareResult,
  diagnosisIds: string[]
): Promise<void> {
  const { client, form, post, resultAt } = context;
  const { subject, encounter, practitioner } = references(context);

  await sendDispenses(context, care.prescriptionIds);

  for (const topic of form.educations) {
    await post(
      `Edukasi ${topic}`,
      "Procedure",
      () =>
        createEncounterProcedureBuilder({
          subject,
          encounter,
          procedure: {
            status: "completed",
            category: snomed("409073007", "Education"),
            code: {
              coding: [
                {
                  system: `${TERMINOLOGY}/CodeSystem/kptl`,
                  code: "10913",
                  display: "Edukasi Kesehatan Individu",
                },
                { system: SNOMED_CT_SYSTEM, code: topic, display: EDUCATIONS[topic] },
              ],
            },
            performedDateTime: resultAt,
            performer: [{ actor: practitioner }],
          },
        }).build(),
      (payload) => client.procedure.create(payload),
      { section: "education" }
    );
  }

  await sendDeviceHandovers(context, care.devices);

  const { prognosis, dischargeCondition } = form;
  const { vitalIds, consciousnessId, findingIds } = care.exam;
  const examined = linksTo("Observation", [...vitalIds, consciousnessId, ...findingIds]);
  const results = supportingResults(context, care.radiologyIds);
  const investigation = [
    ...(examined.length ? [{ code: { text: "Pemeriksaan fisik" }, item: examined }] : []),
    ...(results.length ? [{ code: { text: "Pemeriksaan penunjang" }, item: results }] : []),
  ];
  const finding = form.diagnoses
    .toSorted((a, b) => Number(b.primary) - Number(a.primary))
    .flatMap(({ code, name, certainty }, index) => {
      const [itemReference] = linksTo("Condition", [diagnosisIds[index] ?? ""]);
      if (certainty || !itemReference) return [];
      return [{ itemCodeableConcept: concept(ICD10, code, name), itemReference }];
    });
  if (prognosis) {
    await post(
      "Prognosis",
      "ClinicalImpression",
      () => ({
        resourceType: "ClinicalImpression" as const,
        status: "completed" as const,
        code: snomed("20481000", "Determination of prognosis"),
        subject,
        encounter,
        effectiveDateTime: resultAt,
        date: resultAt,
        assessor: practitioner,
        ...(finding[0] ? { problem: [finding[0].itemReference], finding } : {}),
        ...(investigation.length ? { investigation } : {}),
        ...(form.prognosisSummary ? { summary: form.prognosisSummary } : {}),
        prognosisCodeableConcept: [snomed(prognosis, PROGNOSES[prognosis])],
      }),
      (payload) => client.clinicalImpression.create(payload),
      { section: "dischargeState" }
    );
  }

  await sendDischargePlan(context);
  await sendFollowUp(context, diagnosisIds);

  if (dischargeCondition) {
    await post(
      "Kondisi saat pulang",
      "Condition",
      () => ({
        resourceType: "Condition" as const,
        clinicalStatus: concept(`${HL7}/condition-clinical`, "active", "Active"),
        category: [concept(`${HL7}/condition-category`, "problem-list-item", "Problem List Item")],
        code: snomed(dischargeCondition, DISCHARGE_CONDITIONS[dischargeCondition]),
        subject,
        encounter,
        recordedDate: resultAt,
        recorder: practitioner,
      }),
      (payload) => client.condition.create(payload),
      { section: "dischargeState" }
    );
  }
}

/** Perencanaan pemulangan: kriteria pasien (Observation) dan rencananya (CarePlan). */
async function sendDischargePlan(context: ClinicalContext) {
  const { client, form, post, resultAt } = context;
  const { subject, encounter, practitioner } = references(context);
  const { dischargeCriteria, dischargePlan } = form;
  if (dischargeCriteria) {
    await post(
      "Kriteria rencana pemulangan",
      "Observation",
      () => ({
        resourceType: "Observation" as const,
        status: "final" as const,
        category: [concept(`${HL7}/observation-category`, "survey", "Survey")],
        code: concept(
          CLINICAL_TERM,
          "OC000055",
          "Kriteria Pasien yang dilakukan Rencana Pemulangan"
        ),
        subject,
        encounter,
        performer: [practitioner],
        effectiveDateTime: resultAt,
        issued: resultAt,
        valueCodeableConcept: concept(
          CLINICAL_TERM,
          dischargeCriteria,
          DISCHARGE_CRITERIA[dischargeCriteria]
        ),
      }),
      (payload) => client.observation.create(payload),
      { section: "followUp" }
    );
  }
  if (dischargePlan) {
    const category = snomed("736372004", "Discharge care plan");
    const title = "Perencanaan Pemulangan Pasien";
    await sendCarePlan(context, title, category, dischargePlan, resultAt, "followUp");
  }
}

function sendCarePlan(
  context: ClinicalContext,
  title: string,
  category: ReturnType<typeof concept>,
  description: string,
  created: string,
  section: "carePlan" | "followUp"
) {
  const { subject, encounter, practitioner } = references(context);
  return context.post(
    title,
    "CarePlan",
    () => ({
      resourceType: "CarePlan" as const,
      title,
      status: "active" as const,
      intent: "plan" as const,
      category: [category],
      description,
      subject,
      encounter,
      created,
      author: practitioner,
    }),
    (payload) => context.client.carePlan.create(payload),
    { section }
  );
}

/** Kontrol, konsultasi, rujukan, atau rawat inap; rawat inap ditambah Surat Perintah Rawat Inap. */
async function sendFollowUp(context: ClinicalContext, diagnosisIds: string[]) {
  const { client, identity, form, post, resultAt } = context;
  const { subject, encounter, practitioner } = references(context);
  if (!form.followUp) return;

  const kind: { code: string; display: string; referral?: true; admission?: true } =
    FOLLOW_UPS[form.followUp];
  const order = {
    resourceType: "ServiceRequest" as const,
    status: "active" as const,
    subject,
    encounter,
    authoredOn: resultAt,
    requester: practitioner,
    performer: [practitioner],
    ...reasonFor(form),
    ...(diagnosisIds.length
      ? { reasonReference: linksTo("Condition", diagnosisIds.slice(0, 1)) }
      : {}),
  };
  const place = (code: string, display: string) => concept(`${HL7}/v3-RoleCode`, code, display);
  await post(
    kind.referral ? "Rujukan keluar" : "Rencana tindak lanjut",
    "ServiceRequest",
    () => ({
      ...order,
      identifier: [
        officialNumber(
          `servicerequest/${identity.organizationId}`,
          `${identity.registrationNumber}-T`
        ),
      ],
      intent: "original-order" as const,
      priority: "routine" as const,
      category: [snomed("3457005", "Patient referral")],
      code: snomed(kind.code, kind.display),
      occurrenceDateTime: form.followUpDate,
      locationCode: [
        kind.referral || kind.admission
          ? place("HOSP", "Hospital")
          : place("OF", "Outpatient facility"),
        ...(kind.referral && form.ambulance ? [place("AMB", "Ambulance")] : []),
      ],
      ...(kind.referral ? {} : { locationReference: linksTo("Location", [identity.location.id]) }),
      ...(form.followUpInstruction ? { patientInstruction: form.followUpInstruction } : {}),
    }),
    (payload) => client.serviceRequest.create(payload),
    { section: "followUp" }
  );
  if (!kind.admission) return;
  const supportingInfo = [...context.sent("vitalSigns"), ...context.sent("laboratory")].filter(
    ({ reference }) => reference.startsWith("Observation/")
  );
  await post(
    "Surat perintah rawat inap",
    "ServiceRequest",
    () => ({
      ...order,
      ...INPATIENT_ADMISSION_ORDER,
      intent: "order" as const,
      occurrencePeriod: { start: form.followUpDate },
      ...(form.admissionOrder ? { orderDetail: [{ text: form.admissionOrder }] } : {}),
      ...(form.admissionNote ? { note: [{ text: form.admissionNote }] } : {}),
      ...(supportingInfo.length ? { supportingInfo } : {}),
    }),
    (payload) => client.serviceRequest.create(payload),
    { section: "followUp" }
  );
}
