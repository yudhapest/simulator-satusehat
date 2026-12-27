import { z } from "zod";
import {
  EXAM_COMPONENTS,
  GOAL_ACHIEVEMENTS,
  NOVELTY,
  NUTRITION_RISKS,
  PROCEDURE_EXAMS,
  PROCEDURE_REPORT_SECTIONS,
  PSYCHOLOGICAL_STATUSES,
  RISK_TYPES,
  SCREENING_KEYS,
  SERVICE_TYPES,
} from "./assessmentTerms";
import { code, number, optional, keys, rows, text, time } from "./fieldTypes";

const YES_NO = new Map([
  ["ya", "yes"],
  ["yes", "yes"],
  ["tidak", "no"],
  ["no", "no"],
]);

/**
 * Jenis layanan, dokter lain, skrining, pemeriksaan fungsional, tujuan perawatan, rasional klinis,
 * risiko, dan hasil tindakan. Semua boleh kosong; yang kosong tidak dibuatkan resource.
 */
export const assessmentShape = {
  // Encounter
  serviceType: optional(keys(SERVICE_TYPES)),
  facilityNovelty: optional(NOVELTY),
  specialtyNovelty: optional(NOVELTY),
  episodeNovelty: optional(NOVELTY),
  /** ID HealthcareService milik rumah sakit di SATUSEHAT. */
  healthcareServiceId: text(64),
  /** Pergantian DPJP (ATND) atau rawat bersama (SPRF), untuk IGD dan rawat inap. */
  doctors: rows(
    z.object({
      at: time,
      type: z.enum(["ATND", "SPRF"]),
      doctorName: text(255),
      practitionerId: text(64),
    })
  ),
  // Skrining IGD
  screeningAnswers: rows(
    z.object({ question: z.enum(SCREENING_KEYS), answer: optional(["yes", "no"]) })
  ),
  nortonScore: number,
  nutritionScore: number,
  nutritionRisk: optional(keys(NUTRITION_RISKS)),
  /** Penurunan berat badan 6 bulan terakhir (kg), pertanyaan 1.1 gizi dewasa. */
  weightLoss: number,
  // Pemeriksaan fungsional
  psychological: optional(keys(PSYCHOLOGICAL_STATUSES)),
  psychologicalNote: text(255),
  /** WHODAS 2.0, rawat inap. */
  adlScore: number,
  // Perjalanan penyakit dan tujuan perawatan
  illnessCourse: text(4000),
  goal: text(1000),
  goalTargets: rows(z.object({ code, name: text(255), dueDate: text(10) })),
  goalAchievement: optional(keys(GOAL_ACHIEVEMENTS)),
  /** Keadaan pasien dari hari ke hari, rawat inap. */
  dailyConditions: rows(
    z.object({
      code,
      name: text(255),
      onsetAt: time,
      note: text(500),
      /** Terisi berarti kondisinya sudah hilang. */
      resolvedAt: time,
      resolvedNote: text(500),
    })
  ),
  // Rasional klinis dan risiko
  clinicalRationale: text(4000),
  riskType: optional(keys(RISK_TYPES)),
  riskOutcomeCode: code,
  riskOutcomeName: text(255),
  /** Persen, 0 sampai 100. */
  riskProbability: number,
  riskMitigation: text(1000),
  // Hasil tindakan
  procedureResults: rows(
    z.object({
      /** Kode ICD-9-CM di `procedures`. */
      procedureCode: code,
      component: z.enum(keys(EXAM_COMPONENTS)),
      /** "yes"/"no" (boleh diketik Ya atau Tidak), atau angka bila komponennya bersatuan. */
      value: text(20).transform((value) => YES_NO.get(value.toLowerCase()) ?? value),
    })
  ),
  /** Kode ICD-9-CM di `procedures` yang dibuatkan Laporan Tindakan. */
  procedureReportCode: code,
  procedureReport: rows(
    z.object({ section: z.enum(keys(PROCEDURE_REPORT_SECTIONS)), text: text(8000) })
  ),
  /** Ringkasan pada prognosis. */
  prognosisSummary: text(1000),
};

/** Dipakai kolom hasil di tabel tindakan. */
export const procedureExam = optional(keys(PROCEDURE_EXAMS));

export const assessmentLabels = {
  serviceType: "Jenis layanan",
  facilityNovelty: "Pasien di faskes",
  specialtyNovelty: "Pasien di spesialisasi",
  episodeNovelty: "Episode pelayanan",
  healthcareServiceId: "ID HealthcareService",
  doctors: "Dokter lain",
  screeningAnswers: "Skrining",
  nortonScore: "Skor Norton",
  nutritionScore: "Skor skrining gizi",
  nutritionRisk: "Hasil skrining gizi",
  weightLoss: "Penurunan berat badan",
  psychological: "Status psikologis",
  psychologicalNote: "Keterangan status psikologis",
  adlScore: "Skor ADL",
  illnessCourse: "Riwayat perjalanan penyakit",
  goal: "Tujuan perawatan",
  goalTargets: "Target perawatan",
  goalAchievement: "Perkembangan tujuan",
  dailyConditions: "Kondisi harian",
  clinicalRationale: "Rasional klinis",
  riskType: "Jenis risiko",
  riskOutcomeCode: "Kode risiko",
  riskOutcomeName: "Nama risiko",
  riskProbability: "Kemungkinan risiko",
  riskMitigation: "Pencegahan risiko",
  procedureResults: "Hasil tindakan",
  procedureReportCode: "Kode tindakan laporan",
  procedureReport: "Laporan tindakan",
  prognosisSummary: "Ringkasan prognosis",
};
