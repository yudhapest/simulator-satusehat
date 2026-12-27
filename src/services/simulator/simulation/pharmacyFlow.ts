import { UCUM_SYSTEM } from "@digitalmedika/satusehat";
import {
  COMPOUND_FORMS,
  DOSAGE_ADVICE,
  PRESCRIPTION_REVIEW,
  REVIEW_FINDINGS,
  ROUTES,
  THERAPY_COURSES,
} from "../../../requests/simulator/clinicalTerms";
import type { VisitForm } from "../../../requests/simulator/visitRequest";
import {
  CLINICAL_TERM,
  concept,
  HL7,
  toIsoOr,
  handoverTimes,
  latest,
  linksTo,
  officialNumber,
  reasonFor,
  references,
  snomed,
  toIso,
  type ClinicalContext,
} from "./flowContext";
import { amount, compoundMedication, plainMedication, type DoseUnit } from "./medicationParts";

type Prescription = VisitForm["prescriptions"][number];

/** Satu baris resep, obat jadi maupun racikan. */
interface Item {
  name: string;
  /** Kode KFA, atau nama racikan. */
  label: string;
  itemNumber: string;
  unit: DoseUnit | "";
  course: Prescription["course"];
  dosing: VisitForm["compounds"][number] | Prescription;
  /** Hanya ada pada obat jadi. */
  extra: Pick<Prescription, "when" | "asNeeded" | "firstDays"> | null;
  medication: (stage: "request" | "dispense") => ReturnType<typeof plainMedication>;
}

const MEDICATION_CATEGORIES = {
  rajal: ["outpatient", "Outpatient"],
  igd: ["outpatient", "Outpatient"],
  ranap: ["inpatient", "Inpatient"],
} as const;

const route = (code: Item["dosing"]["route"]) =>
  code ? { route: concept("http://www.whocc.no/atc", code, ROUTES[code]) } : {};
const days = (value: number) => ({ value, unit: "days", system: UCUM_SYSTEM, code: "d" });

/** Rawat inap memakai kategori inpatient, termasuk untuk obat pulangnya. */
function category(context: ClinicalContext, system: string) {
  const [code, display] = MEDICATION_CATEGORIES[context.form.visitType];
  return concept(system, code, display);
}

/** Obat jadi lebih dulu, lalu racikan. Urutan ini juga urutan ID resepnya. */
function items({ identity, form }: ClinicalContext): Item[] {
  const { organizationId, registrationNumber } = identity;
  return [
    ...form.prescriptions.map((row, index): Item => {
      const itemNumber = `${registrationNumber}-${index + 1}`;
      const medication = (stage: "request" | "dispense") =>
        plainMedication(organizationId, itemNumber, row, { batch: stage === "dispense" });
      const { name, code, unit, course } = row;
      return { name, label: code, itemNumber, unit, course, dosing: row, extra: row, medication };
    }),
    ...form.compounds.map((row, index): Item => {
      const itemNumber = `${registrationNumber}-C${index + 1}`;
      return {
        name: row.name,
        label: `racikan ${row.name}`,
        itemNumber,
        unit: COMPOUND_FORMS[row.form].unit,
        course: "",
        dosing: row,
        extra: null,
        medication: (stage) => compoundMedication(organizationId, itemNumber, form, row, stage),
      };
    }),
  ];
}

/** Bagian yang sama antara resep dan penyerahan. */
function prescriptionParts(context: ClinicalContext, item: Item, stage: "request" | "dispense") {
  const { organizationId, registrationNumber } = context.identity;
  const { dosing, extra } = item;
  return {
    ...item.medication(stage),
    identifier: [
      officialNumber(`prescription/${organizationId}`, registrationNumber),
      officialNumber(`prescription-item/${organizationId}`, item.itemNumber),
    ],
    dosageInstruction: [
      {
        sequence: 1,
        ...(dosing.advice
          ? { additionalInstruction: [snomed(dosing.advice, DOSAGE_ADVICE[dosing.advice])] }
          : {}),
        ...(dosing.instruction ? { patientInstruction: dosing.instruction } : {}),
        ...(dosing.frequency
          ? {
              timing: {
                repeat: {
                  frequency: Number(dosing.frequency),
                  period: 1,
                  periodUnit: "d",
                  ...(extra?.when ? { when: [extra.when] } : {}),
                },
              },
            }
          : {}),
        ...(extra?.asNeeded ? { asNeededCodeableConcept: { text: extra.asNeeded } } : {}),
        ...route(dosing.route),
        ...(dosing.dose
          ? {
              doseAndRate: [
                {
                  type: concept(`${HL7}/dose-rate-type`, "ordered", "Ordered"),
                  doseQuantity: amount(dosing.dose, item.unit),
                },
              ],
            }
          : {}),
      },
    ],
  };
}

const resumeSection = ({ dosing }: Item) =>
  ({ section: dosing.takeHome ? "homeMedication" : "visitMedication" }) as const;

/** Lama pemakaian dan masa berlaku resep; kosong bila aturan pakainya hanya berupa teks. */
function supplyDuration(value: string, start: string) {
  if (!value) return {};
  const supply = days(Number(value));
  const end = new Date(Date.parse(start) + supply.value * 86_400_000).toISOString();
  return { validityPeriod: { start, end }, expectedSupplyDuration: supply };
}

/** Resep, lalu telaahnya oleh apoteker. */
export async function sendPrescriptions(context: ClinicalContext): Promise<string[]> {
  const { client, form, post, examinedAt } = context;
  const { subject, encounter, practitioner, organization } = references(context);
  const ids: string[] = [];
  for (const item of items(context)) {
    const { course, dosing } = item;
    const orderedAt = toIsoOr(dosing.orderedAt, examinedAt);
    const id = await post(
      `Resep ${item.label}`,
      "MedicationRequest",
      () => ({
        resourceType: "MedicationRequest" as const,
        ...prescriptionParts(context, item, "request"),
        status: "completed" as const,
        intent: "order" as const,
        category: [category(context, `${HL7}/medicationrequest-category`)],
        priority: "routine" as const,
        subject,
        encounter,
        authoredOn: orderedAt,
        requester: practitioner,
        ...reasonFor(form),
        ...(course
          ? {
              courseOfTherapyType: concept(
                `${HL7}/medicationrequest-course-of-therapy`,
                course,
                THERAPY_COURSES[course]
              ),
            }
          : {}),
        dispenseRequest: {
          ...supplyDuration(dosing.days, orderedAt),
          numberOfRepeatsAllowed: 0,
          quantity: amount(dosing.quantity, item.unit),
          performer: organization,
        },
      }),
      (payload) => client.medicationRequest.create(payload),
      resumeSection(item)
    );
    ids.push(id);
  }
  const written = items(context).map(({ dosing }) => toIsoOr(dosing.orderedAt, examinedAt));
  const reviewedAt = toIsoOr(form.prescriptionReviewedAt, latest(examinedAt, ...written));
  await sendReview({ ...context, examinedAt: reviewedAt }, ids);
  return ids;
}

/** Pengkajian resep (Questionnaire Q0007), sekali untuk semua resep pada kunjungan ini. */
async function sendReview(context: ClinicalContext, prescriptionIds: string[]) {
  const { client, form, post, examinedAt } = context;
  const { subject, encounter, practitioner } = references(context);
  const answers = new Map(form.prescriptionReview.map((row) => [row.question, row.answer]));
  if (prescriptionIds.length === 0 || ![...answers.values()].some(Boolean)) return;

  const answer = (question: string) => {
    const yes = answers.get(question) === "yes";
    if (REVIEW_FINDINGS.includes(question)) return { valueBoolean: yes };
    const [code, display] = yes ? ["OV000052", "Sesuai"] : ["OV000053", "Tidak Sesuai"];
    return { valueCoding: { system: CLINICAL_TERM, code, display } };
  };
  await post(
    "Pengkajian resep",
    "QuestionnaireResponse",
    () => ({
      resourceType: "QuestionnaireResponse" as const,
      questionnaire: "https://fhir.kemkes.go.id/Questionnaire/Q0007",
      status: "completed" as const,
      subject,
      encounter,
      authored: examinedAt,
      author: practitioner,
      source: { reference: subject.reference },
      item: [
        ...PRESCRIPTION_REVIEW.map(({ linkId, text, questions }) => ({
          linkId,
          text,
          item: Object.entries(questions).map(([question, title]) => ({
            linkId: question,
            text: title,
            answer: [answer(question)],
          })),
        })),
        {
          linkId: "4",
          text: "Resep yang dilakukan pengkajian resep",
          answer: linksTo("MedicationRequest", prescriptionIds).map((valueReference) => ({
            valueReference,
          })),
        },
      ],
    }),
    (payload) => client.questionnaireResponse.create(payload),
    { section: "visitMedication" }
  );
}

/** Obat yang diberikan petugas selama dirawat (suntik, infus, atau minum di tempat). */
export async function sendAdministrations(
  context: ClinicalContext,
  prescriptionIds: string[]
): Promise<string[]> {
  const { client, identity, form, post } = context;
  const { subject, encounter, practitioner } = references(context);
  const ids: string[] = [];
  for (const [index, row] of form.administrations.entries()) {
    const position = form.prescriptions.findIndex((item) => item.code === row.prescriptionCode);
    const prescription = form.prescriptions[position];
    if (!prescription) continue;
    const start = toIso(row.startedAt);
    const id = await post(
      `Pemberian obat ${prescription.code}`,
      "MedicationAdministration",
      () => ({
        resourceType: "MedicationAdministration" as const,
        ...plainMedication(
          identity.organizationId,
          `${identity.registrationNumber}-P${index + 1}`,
          prescription,
          { batch: true }
        ),
        status: row.status,
        category: category(context, `${HL7}/medication-admin-category`),
        subject,
        context: encounter,
        effectivePeriod: { start, ...(row.endedAt ? { end: toIsoOr(row.endedAt, start) } : {}) },
        performer: [{ actor: practitioner }],
        ...(row.status === "not-done"
          ? {}
          : {
              reasonCode: [concept(`${HL7}/reason-medication-given`, "b", "Given as Ordered")],
            }),
        request: { reference: `MedicationRequest/${prescriptionIds[position]}` },
        dosage: { ...route(prescription.route), dose: amount(row.dose, prescription.unit) },
        ...(row.note ? { note: [{ text: row.note }] } : {}),
      }),
      (payload) => client.medicationAdministration.create(payload),
      { section: "visitMedication" }
    );
    ids.push(id);
  }
  return ids;
}

/** Obat kronis diserahkan dua kali dari satu resep, mis. hari 1-7 lalu hari 8-30. */
export function handovers({ dosing, extra }: Pick<Item, "dosing" | "extra">) {
  const total = Number(dosing.days);
  const first = Number(extra?.firstDays);
  if (!first || first >= total) {
    return [{ suffix: "", quantity: dosing.quantity, supply: total }];
  }
  const quantity = (Number(dosing.quantity) * first) / total;
  return [
    { suffix: ` hari 1-${first}`, quantity: String(quantity), supply: first },
    {
      suffix: ` hari ${first + 1}-${total}`,
      quantity: String(Number(dosing.quantity) - quantity),
      supply: total - first,
    },
  ];
}

export async function sendDispenses(context: ClinicalContext, prescriptionIds: string[]) {
  const { client, identity, post, resultAt } = context;
  const { subject, encounter, practitioner } = references(context);
  for (const [index, item] of items(context).entries()) {
    const { dosing } = item;
    if (!dosing.dispensed) continue;
    const { whenPrepared, whenHandedOver } = handoverTimes(dosing, resultAt);
    for (const { suffix, quantity, supply } of handovers(item)) {
      await post(
        `Penyerahan obat ${item.label}${suffix}`,
        "MedicationDispense",
        () => ({
          resourceType: "MedicationDispense" as const,
          ...prescriptionParts(context, item, "dispense"),
          status: "completed" as const,
          category: category(
            context,
            "http://terminology.hl7.org/fhir/CodeSystem/medicationdispense-category"
          ),
          subject,
          context: encounter,
          performer: [{ actor: practitioner }],
          location: { reference: `Location/${identity.location.id}` },
          authorizingPrescription: [{ reference: `MedicationRequest/${prescriptionIds[index]}` }],
          quantity: amount(quantity, item.unit),
          ...(supply ? { daysSupply: days(supply) } : {}),
          whenPrepared,
          whenHandedOver,
        }),
        (payload) => client.medicationDispense.create(payload),
        resumeSection(item)
      );
    }
  }
}
