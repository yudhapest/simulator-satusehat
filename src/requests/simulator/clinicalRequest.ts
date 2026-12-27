import { z } from "zod";
import {
  OBSERVATION_CONSCIOUSNESS_LEVELS,
  OBSERVATION_HEAD_TO_TOE_EXAMS,
  type ObservationConsciousnessLevel,
  type ObservationHeadToToeSite,
} from "@digitalmedika/satusehat";
import {
  COLLECTION_METHODS,
  COLLECTION_SITES,
  COMPOUND_FORMS,
  COMPOUND_TYPES,
  DISCHARGE_CONDITIONS,
  DISCHARGE_CRITERIA,
  DOSAGE_ADVICE,
  DOSE_TIMES,
  DOSE_UNITS,
  EDUCATIONS,
  FALL_SCALES,
  FASTING,
  FOLLOW_UPS,
  INGREDIENT_UNITS,
  INTERPRETATIONS,
  LAB_SECTIONS,
  MODALITIES,
  NIPS_ITEMS,
  PAIN_SCALES,
  PREGNANCY_STATUSES,
  PROCEDURE_CATEGORIES,
  PROGNOSES,
  REVIEW_QUESTIONS,
  ROUTES,
  SPECIMENS,
  THERAPY_COURSES,
} from "./clinicalTerms";
import { procedureExam } from "./assessmentRequest";
import { code, keys, number, optional, rows, text, time } from "./fieldTypes";

const priority = z.enum(["routine", "urgent", "asap", "stat"]).default("routine");

/** Aturan pakai, sama untuk obat jadi dan racikan. */
const dosing = {
  dose: number,
  frequency: number,
  days: number,
  quantity: number,
  route: optional(keys(ROUTES)),
  advice: optional(keys(DOSAGE_ADVICE)),
  instruction: text(500),
  /** Jam resep ditulis; kosong mengikuti jam dilayani. */
  orderedAt: time,
  /** Jam obat disiapkan dan diserahkan; kosong mengikuti jam selesai. */
  preparedAt: time,
  handedOverAt: time,
  dispensed: z.boolean(),
  /** Obat yang dibawa pulang; di resume medis masuk bagian Obat Pulang. */
  takeHome: z.boolean().default(false),
};

/**
 * Data klinis mengikuti urutan panduan Resume Medis (rawat jalan, IGD, rawat inap). Semua boleh
 * kosong; yang kosong tidak dibuatkan resource. Aturannya di simulation/clinicalRules.ts.
 */
export const clinicalShape = {
  // Anamnesis
  /** Jam anamnesis dan pemeriksaan fisik; kosong mengikuti jam dilayani. */
  anamnesisAt: time,
  physicalExamAt: time,
  complaints: rows(
    z.object({
      type: z.enum(["chief", "accompanying"]),
      code,
      name: text(255),
      onsetAt: time,
      note: text(500),
    })
  ),
  histories: rows(
    z.object({
      type: z.enum(["personal-active", "personal-inactive", "family"]),
      code,
      name: text(255),
      /** Hanya untuk penyakit pribadi. */
      onsetAt: time,
      note: text(500),
    })
  ),
  allergies: rows(
    z.object({
      category: z.enum(["medication", "food", "environment", "biologic"]),
      code,
      name: text(255),
      reaction: text(255),
    })
  ),
  medicationHistories: rows(
    z.object({
      code,
      name: text(255),
      status: z.enum(["active", "completed", "stopped"]),
      category: optional(["outpatient", "inpatient", "community"]),
      dosage: text(500),
      takenAt: time,
      note: text(500),
    })
  ),
  // Pemeriksaan fisik
  heartRate: number,
  respiratoryRate: number,
  systolic: number,
  diastolic: number,
  temperature: number,
  height: number,
  weight: number,
  bodySurfaceArea: number,
  consciousness: optional(keys<ObservationConsciousnessLevel>(OBSERVATION_CONSCIOUSNESS_LEVELS)),
  examFindings: rows(
    z.object({
      site: z.enum(keys<ObservationHeadToToeSite>(OBSERVATION_HEAD_TO_TOE_EXAMS)),
      finding: text(1000),
    })
  ),
  // Nyeri dan risiko jatuh
  pain: optional(["yes", "no"]),
  painScale: optional(keys(PAIN_SCALES)),
  /** Dihitung sendiri untuk NIPS. */
  painScore: number,
  nipsFace: optional(keys(NIPS_ITEMS.nipsFace.answers)),
  nipsCry: optional(keys(NIPS_ITEMS.nipsCry.answers)),
  nipsBreathing: optional(keys(NIPS_ITEMS.nipsBreathing.answers)),
  nipsArms: optional(keys(NIPS_ITEMS.nipsArms.answers)),
  nipsLegs: optional(keys(NIPS_ITEMS.nipsLegs.answers)),
  nipsArousal: optional(keys(NIPS_ITEMS.nipsArousal.answers)),
  painLocation: text(255),
  painCause: text(500),
  painDuration: number,
  painDurationUnit: z.enum(["min", "h", "d"]).default("h"),
  painFrequency: text(500),
  fallScale: optional(keys(FALL_SCALES)),
  fallScore: number,
  // Rencana perawatan
  carePlan: text(2000),
  medicalInstruction: text(2000),
  // Laboratorium
  /** Jam mulai puasa, bila ada pemeriksaan lab yang butuh puasa. */
  fastingStartedAt: time,
  labOrders: rows(
    z.object({
      code,
      name: text(255),
      specimen: z.enum(keys(SPECIMENS)),
      fasting: optional(keys(FASTING)),
      priority,
      section: z.enum(keys(LAB_SECTIONS)).default("LAB"),
      method: optional(keys(COLLECTION_METHODS)),
      site: optional(keys(COLLECTION_SITES)),
      /** Volume spesimen dalam mL. */
      volume: number,
      /** Jam yang kosong mengikuti jam dilayani. */
      orderedAt: time,
      collectedAt: time,
      /** Jam fiksasi, hanya bila spesimennya difiksasi. */
      fixedAt: time,
      transportedAt: time,
      receivedAt: time,
      processedAt: time,
      /** Jam hasil keluar dari lab. Kosong berarti mengikuti jam selesai kunjungan. */
      resultedAt: time,
      /** Jam hasil diterima unit pengirim; kosong mengikuti jam hasil keluar. */
      resultReceivedAt: time,
      condition: text(255),
      note: text(500),
      conclusion: text(1000),
    })
  ),
  labResults: rows(
    z.object({
      /** Kode LOINC permintaan di `labOrders`. */
      orderCode: code,
      code,
      name: text(255),
      value: text(1000),
      /** Kode jawaban untuk hasil nominal atau ordinal: LOINC (LA...) atau SNOMED CT. */
      valueCode: code,
      unit: text(30),
      interpretation: optional(keys(INTERPRETATIONS)),
      low: number,
      high: number,
      referenceText: text(255),
    })
  ),
  // Radiologi
  pregnancy: optional(keys(PREGNANCY_STATUSES)),
  radiologyFasting: optional(keys(FASTING)),
  radiologyFastingStartedAt: time,
  contrastAllergy: optional(["active", "inactive"]),
  contrastAllergyCode: code,
  contrastAllergyName: text(255),
  radiologies: rows(
    z.object({
      code,
      name: text(255),
      modality: z.enum(keys(MODALITIES)),
      priority,
      /** AE title alat radiologi tujuan. */
      aeTitle: text(16),
      contrastCode: code,
      contrastName: text(255),
      orderedAt: time,
      scheduledAt: time,
      resultedAt: time,
      note: text(500),
      /** ID ImagingStudy yang dibuat DICOM Router. */
      imagingStudyId: text(64),
      result: text(4000),
      conclusion: text(1000),
    })
  ),
  // Tindakan
  procedures: rows(
    z.object({
      category: z.enum(keys(PROCEDURE_CATEGORIES)),
      code,
      name: text(255),
      priority,
      /** Jam yang kosong mengikuti jam dilayani. */
      orderedAt: time,
      startedAt: time,
      endedAt: time,
      note: text(500),
      exam: procedureExam,
      /** Kesimpulan hasil, dikirim bersama Observation-nya. */
      result: text(1000),
    })
  ),
  // Laporan operasi
  surgeryStartedAt: time,
  surgeryEndedAt: time,
  /** ICD-9-CM tindakan utama. */
  surgeryCode: code,
  surgeryName: text(500),
  surgeryAnesthesia: text(255),
  surgeryPreDiagnosis: text(500),
  surgeryPostDiagnosis: text(500),
  surgeryPlanned: text(500),
  surgeryIndication: text(1000),
  surgeryDescription: text(8000),
  surgeryFindings: text(2000),
  surgeryComplications: text(1000),
  surgeryBloodLoss: text(255),
  surgerySpecimens: text(500),
  surgeryFluids: text(500),
  surgeryDrains: text(255),
  surgeryImplants: text(500),
  surgeryDisposition: text(500),
  surgeryPlan: text(2000),
  /** Komplikasi dan temuan yang punya kode ICD-10, dikirim sebagai Condition. */
  surgeryConditions: rows(
    z.object({ type: z.enum(["complication", "finding"]), code, name: text(255) })
  ),
  // Farmasi
  prescriptions: rows(
    z.object({
      code,
      name: text(255),
      unit: optional(DOSE_UNITS),
      course: optional(keys(THERAPY_COURSES)),
      when: optional(DOSE_TIMES),
      /** Alasan minum bila perlu, mis. demam. */
      asNeeded: text(255),
      /** Obat kronis: hari yang diserahkan lebih dulu; sisanya penyerahan kedua. */
      firstDays: number,
      lotNumber: text(64),
      expirationDate: text(10),
      ...dosing,
    })
  ),
  compounds: rows(
    z.object({
      /** Nama racikan; dirujuk bahannya di `compoundIngredients`. */
      name: text(100),
      type: z.enum(keys(COMPOUND_TYPES)),
      form: z.enum(keys(COMPOUND_FORMS)),
      ...dosing,
    })
  ),
  compoundIngredients: rows(
    z.object({
      compoundName: text(100),
      code,
      name: text(255),
      /** d.t.d.: takaran per satuan jadi. Non d.t.d.: jumlah untuk seluruh racikan. */
      amount: number,
      unit: z.enum(INGREDIENT_UNITS),
      /** Produk KFA 93 yang benar-benar dipakai, untuk penyerahan. */
      productCode: code,
      productName: text(255),
      productAmount: number,
      productUnit: z.enum(INGREDIENT_UNITS).default("TAB"),
    })
  ),
  prescriptionReviewedAt: time,
  prescriptionReview: rows(
    z.object({ question: z.enum(REVIEW_QUESTIONS), answer: optional(["yes", "no"]) })
  ),
  administrations: rows(
    z.object({
      /** Kode KFA obat di `prescriptions`. */
      prescriptionCode: code,
      startedAt: time,
      endedAt: time,
      dose: number,
      status: z.enum(["completed", "in-progress", "not-done", "stopped", "on-hold"]),
      note: text(500),
    })
  ),
  // Alat kesehatan
  devices: rows(
    z.object({
      code,
      name: text(255),
      lotNumber: text(64),
      serialNumber: text(64),
      manufacturer: text(255),
      quantity: number,
      dispensed: z.boolean(),
      orderedAt: time,
      preparedAt: time,
      handedOverAt: time,
      /** Lama pemakaian alat. */
      usedFrom: time,
      usedUntil: time,
      /** Kosong berarti pemakaiannya tidak dicatat. */
      usage: optional(["active", "completed"]),
      note: text(500),
    })
  ),
  // Diet
  dietIntent: z.enum(["proposal", "order"]).default("proposal"),
  dietOrderedAt: time,
  dietItems: rows(
    z.object({
      type: z.enum(["type", "nutrient", "exclude"]),
      code,
      name: text(255),
      /** Hanya untuk zat gizi. */
      amount: number,
      unit: text(30),
    })
  ),
  dietInstruction: text(1000),
  // Diagnosis
  diagnosedAt: time,
  // Pulang
  educations: z
    .array(z.enum(keys(EDUCATIONS)))
    .max(20)
    .default([]),
  prognosis: optional(keys(PROGNOSES)),
  dischargeCondition: optional(keys(DISCHARGE_CONDITIONS)),
  followUp: optional(keys(FOLLOW_UPS)),
  /** YYYY-MM-DD */
  followUpDate: text(10),
  followUpInstruction: text(1000),
  /** Rujukan memakai ambulans. */
  ambulance: optional(["yes"]),
  /** Isi Surat Perintah Rawat Inap. */
  admissionOrder: text(1000),
  admissionNote: text(1000),
  dischargeCriteria: optional(keys(DISCHARGE_CRITERIA)),
  dischargePlan: text(2000),
  /** Perjalanan kunjungan pasien di resume medis. */
  hospitalCourse: text(4000),
};

export const clinicalLabels = {
  anamnesisAt: "Jam anamnesis",
  physicalExamAt: "Jam periksa",
  prescriptionReviewedAt: "Jam pengkajian resep",
  dietOrderedAt: "Jam permintaan diet",
  diagnosedAt: "Jam diagnosis",
  complaints: "Keluhan",
  histories: "Riwayat penyakit",
  allergies: "Alergi",
  medicationHistories: "Riwayat pengobatan",
  heartRate: "Denyut nadi",
  respiratoryRate: "Pernapasan",
  systolic: "Sistolik",
  diastolic: "Diastolik",
  temperature: "Suhu tubuh",
  height: "Tinggi badan",
  weight: "Berat badan",
  bodySurfaceArea: "Luas permukaan tubuh",
  consciousness: "Kesadaran",
  examFindings: "Pemeriksaan head to toe",
  pain: "Nyeri",
  painScale: "Skala nyeri",
  painScore: "Skor nyeri",
  nipsFace: "Ekspresi wajah",
  nipsCry: "Tangisan",
  nipsBreathing: "Pola napas",
  nipsArms: "Lengan",
  nipsLegs: "Tungkai",
  nipsArousal: "Tingkat terjaga",
  painLocation: "Lokasi nyeri",
  painCause: "Penyebab nyeri",
  painDuration: "Durasi nyeri",
  painDurationUnit: "Satuan durasi",
  painFrequency: "Frekuensi nyeri",
  fallScale: "Skala risiko jatuh",
  fallScore: "Skor risiko jatuh",
  carePlan: "Rencana rawat",
  medicalInstruction: "Instruksi medik dan keperawatan",
  fastingStartedAt: "Mulai puasa",
  labOrders: "Permintaan laboratorium",
  labResults: "Hasil laboratorium",
  pregnancy: "Status hamil",
  radiologyFasting: "Puasa radiologi",
  radiologyFastingStartedAt: "Mulai puasa radiologi",
  contrastAllergy: "Alergi kontras",
  contrastAllergyCode: "Kode bahan kontras",
  contrastAllergyName: "Nama bahan kontras",
  radiologies: "Radiologi",
  procedures: "Tindakan",
  surgeryStartedAt: "Mulai operasi",
  surgeryEndedAt: "Selesai operasi",
  surgeryCode: "Kode operasi",
  surgeryName: "Nama operasi",
  surgeryAnesthesia: "Anestesi",
  surgeryPreDiagnosis: "Diagnosis praoperasi",
  surgeryPostDiagnosis: "Diagnosis pascaoperasi",
  surgeryPlanned: "Rencana operasi",
  surgeryIndication: "Indikasi operasi",
  surgeryDescription: "Uraian operasi",
  surgeryFindings: "Temuan operasi",
  surgeryComplications: "Komplikasi operasi",
  surgeryBloodLoss: "Perdarahan",
  surgerySpecimens: "Jaringan diambil",
  surgeryFluids: "Cairan",
  surgeryDrains: "Drain",
  surgeryImplants: "Implan",
  surgeryDisposition: "Setelah operasi",
  surgeryPlan: "Rencana pascaoperasi",
  surgeryConditions: "Kode komplikasi dan temuan",
  prescriptions: "Resep",
  compounds: "Obat racikan",
  compoundIngredients: "Bahan racikan",
  prescriptionReview: "Pengkajian resep",
  administrations: "Pemberian obat",
  devices: "Alat kesehatan",
  dietIntent: "Tujuan diet",
  dietItems: "Diet",
  dietInstruction: "Anjuran diet",
  educations: "Edukasi",
  prognosis: "Prognosis",
  dischargeCondition: "Kondisi saat pulang",
  followUp: "Tindak lanjut",
  followUpDate: "Tanggal tindak lanjut",
  followUpInstruction: "Instruksi tindak lanjut",
  ambulance: "Ambulans",
  admissionOrder: "Keperluan rawat inap",
  admissionNote: "Catatan rawat inap",
  dischargeCriteria: "Kriteria rencana pemulangan",
  dischargePlan: "Rencana pemulangan",
  hospitalCourse: "Perjalanan kunjungan",
};
