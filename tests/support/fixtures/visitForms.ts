import { z } from "zod";
import { REVIEW_QUESTIONS } from "../../../src/requests/simulator/clinicalTerms";
import { visitFormSchema, type VisitForm } from "../../../src/requests/simulator/visitRequest";

/** Isian yang tidak ditulis memakai bawaan skema. */
type Overrides = Partial<z.input<typeof visitFormSchema>>;

/** Form kunjungan selesai yang lengkap; test mengganti bagian yang diuji saja. */
export function visitForm(overrides: Overrides = {}): VisitForm {
  return visitFormSchema.parse({
    registrationNumber: "2612010001",
    patientName: "Pasien Contoh",
    patientIhsNumber: "P00000000001",
    doctorName: "Dokter Contoh",
    practitionerId: "10000000001",
    locationName: "Poli Contoh",
    locationId: "11111111-1111-4111-8111-111111111111",
    status: "finished",
    arrivedAt: "2026-12-01 08:00",
    inProgressAt: "2026-12-01 08:30",
    finishedAt: "2026-12-01 09:00",
    dischargeDisposition: "home",
    diagnoses: [
      { code: "J06.9", name: "Acute upper respiratory infection, unspecified", primary: true },
    ],
    ...overrides,
  });
}

/** Isi semua tab klinis, supaya setiap jenis resource ikut tersusun. */
export function clinicalForm(overrides: Overrides = {}): VisitForm {
  return visitForm({
    complaints: [
      { type: "accompanying", code: "25064002", name: "Headache" },
      { type: "chief", code: "49727002", name: "Cough" },
    ],
    histories: [
      { type: "personal-active", code: "161501007", name: "History of hypertension" },
      { type: "family", code: "160303001", name: "FH: Diabetes mellitus" },
    ],
    allergies: [{ category: "food", code: "227493005", name: "Cashew nuts", reaction: "Gatal" }],
    medicationHistories: [{ code: "92001087", name: "Ampicillin 500 mg", status: "completed" }],
    heartRate: "80",
    systolic: "120",
    diastolic: "80",
    temperature: "36.8",
    consciousness: "248234008",
    examFindings: [{ site: "dada", finding: "Simetris, tidak ada retraksi" }],
    labOrders: [
      {
        code: "58410-2",
        name: "CBC panel - Blood by Automated count",
        specimen: "119297000",
        fasting: "NF",
        conclusion: "Dalam batas normal",
      },
    ],
    labResults: [
      {
        orderCode: "58410-2",
        code: "718-7",
        name: "Hemoglobin [Mass/volume] in Blood",
        value: "13.5",
        unit: "g/dL",
        interpretation: "N",
      },
    ],
    radiologies: [
      {
        code: "30745-4",
        name: "Pemeriksaan toraks",
        modality: "CR",
        result: "Tidak tampak infiltrat",
        conclusion: "Normal",
        aeTitle: "ALATUJI",
        imagingStudyId: "33333333-3333-4333-8333-333333333333",
      },
    ],
    procedures: [{ category: "103693007", code: "89.52", name: "Electrocardiogram" }],
    prescriptions: [
      {
        code: "93001019",
        name: "Obat Uji 500 mg",
        dose: "1",
        unit: "TAB",
        frequency: "3",
        days: "5",
        quantity: "15",
        route: "O",
        instruction: "Sesudah makan",
        dispensed: true,
      },
    ],
    prescriptionReview: REVIEW_QUESTIONS.map((question) => ({ question, answer: "yes" })),
    devices: [
      { code: "32999999", name: "Kursi roda", quantity: "1", dispensed: true, usage: "active" },
    ],
    educations: ["967006"],
    prognosis: "170968001",
    dischargeCondition: "359746009",
    followUp: "185389009",
    followUpDate: "2026-12-08",
    followUpInstruction: "Kontrol bila keluhan menetap",
    ...overrides,
  });
}

/** Kunjungan IGD yang sempat diobservasi lalu lanjut rawat inap. */
export function emergencyForm(overrides: Overrides = {}): VisitForm {
  return clinicalForm({
    visitType: "igd",
    triagedAt: "2026-12-01 08:10",
    observationAt: "2026-12-01 08:45",
    arrivalTransport: "ambulans",
    referralLetter: "yes",
    triageLevel: "urgent",
    airway: "Bebas",
    triageCategory: "kuning",
    followUp: "737481003",
    followUpDate: "2026-12-01",
    dischargeDisposition: "oth",
    dischargeNote: "Pasien dipindahkan dari IGD ke rawat inap.",
    ...overrides,
  });
}

/** Rawat inap dua hari, menunggu kamar dulu dan sekali pindah ruang. */
export function inpatientForm(overrides: Overrides = {}): VisitForm {
  return clinicalForm({
    visitType: "ranap",
    finishedAt: "2026-12-03 09:00",
    serviceClass: "2",
    admitSource: "emd",
    admissionOrderId: "44444444-4444-4444-8444-444444444444",
    moves: [
      {
        at: "2026-12-02 10:00",
        locationName: "Ruang Dua",
        locationId: "22222222-2222-4222-8222-222222222222",
        serviceClass: "1",
        upgradeClass: "naik-kelas",
      },
    ],
    administrations: [
      {
        prescriptionCode: "93001019",
        startedAt: "2026-12-01 12:00",
        endedAt: "",
        dose: "1",
        status: "completed",
      },
    ],
    ...overrides,
  });
}

/** Nyeri, risiko jatuh, racikan, diet, dan operasi. */
export function treatmentFields(overrides: Overrides = {}) {
  return {
    pain: "yes" as const,
    painScale: "nrs" as const,
    painScore: "4",
    painLocation: "Perut kanan bawah",
    painDuration: "2",
    fallScale: "morse" as const,
    fallScore: "45",
    procedures: [{ category: "387713003" as const, code: "47.09", name: "Other appendectomy" }],
    surgeryStartedAt: "2026-12-01 08:40",
    surgeryEndedAt: "2026-12-01 08:55",
    surgeryCode: "47.09",
    surgeryName: "Other appendectomy",
    surgeryAnesthesia: "Umum",
    surgeryDescription: "Uraian contoh",
    surgeryConditions: [
      { type: "finding" as const, code: "K35.8", name: "Acute appendicitis, other" },
    ],
    compounds: [
      {
        name: "Puyer Uji",
        type: "SD" as const,
        form: "BS047" as const,
        dose: "1",
        frequency: "2",
        days: "5",
        quantity: "10",
        route: "O" as const,
        dispensed: true,
        takeHome: true,
      },
    ],
    compoundIngredients: [
      {
        compoundName: "Puyer Uji",
        code: "91000001",
        name: "Zat Uji",
        amount: "150",
        unit: "mg" as const,
        productCode: "93000001",
        productName: "Produk Uji",
        productAmount: "3",
      },
    ],
    dietItems: [
      { type: "type" as const, code: "435731000124108", name: "Liquid diet" },
      {
        type: "nutrient" as const,
        code: "88878007",
        name: "Protein",
        amount: "60",
        unit: "g",
      },
      { type: "exclude" as const, code: "1296980001", name: "Soft drink" },
    ],
    dietInstruction: "Makan sedikit tetapi sering",
    ...overrides,
  };
}

/** Layanan, tujuan perawatan, rasional klinis, risiko, tindakan bertahap, dan laporannya. */
export function assessmentFields(overrides: Overrides = {}): Overrides {
  return {
    serviceType: "124",
    facilityNovelty: "new",
    specialtyNovelty: "returning",
    episodeNovelty: "new",
    healthcareServiceId: "66666666-6666-4666-8666-666666666666",
    diagnoses: [
      {
        code: "J06.9",
        name: "Acute upper respiratory infection, unspecified",
        primary: true,
        onsetAt: "2026-11-29 08:00",
        note: "Catatan contoh",
      },
      { code: "J18.9", name: "Pneumonia, unspecified", primary: false, certainty: "differential" },
    ],
    psychological: "74964007",
    psychologicalNote: "Gelisah",
    illnessCourse: "Membaik sejak kemarin",
    goal: "Demam turun dalam tiga hari",
    goalTargets: [
      { code: "718-7", name: "Hemoglobin [Mass/volume] in Blood", dueDate: "2026-12-05" },
    ],
    goalAchievement: "achieved",
    clinicalRationale: "Gejala dan hasil lab sesuai infeksi ringan",
    riskType: "709510001",
    riskOutcomeCode: "233604007",
    riskOutcomeName: "Pneumonia",
    riskProbability: "25",
    riskMitigation: "Kontrol bila sesak",
    prognosisSummary: "Diharapkan sembuh",
    procedures: [
      {
        category: "103693007",
        code: "89.52",
        name: "Electrocardiogram",
        orderedAt: "2026-12-01 08:32",
        startedAt: "2026-12-01 08:40",
        endedAt: "2026-12-01 08:50",
        note: "Tanpa keluhan",
        exam: "ekg",
        result: "Irama sinus",
      },
    ],
    procedureResults: [{ procedureCode: "89.52", component: "426783006", value: "Ya" }],
    procedureReportCode: "89.52",
    procedureReport: [
      { section: "indications", text: "Nyeri dada" },
      { section: "findings", text: "Irama sinus" },
    ],
    ...overrides,
  };
}

/** Skrining IGD: umum, batuk, dan gizi dewasa. */
export function screeningFields(overrides: Overrides = {}): Overrides {
  const yes = (...questions: string[]) =>
    questions.map((question) => ({ question, answer: "yes" as const }));
  return {
    screeningAnswers: [
      ...yes("sign.decubitus", "sign.nausea", "sign.function"),
      ...yes("cough.1", "cough.2", "cough.3", "cough.4", "cough.5", "adult.1", "adult.2"),
    ],
    nortonScore: "12",
    nutritionScore: "3",
    nutritionRisk: "OV000300",
    weightLoss: "4",
    ...overrides,
  };
}
