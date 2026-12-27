import { z } from "zod";
import { assessmentLabels, assessmentShape } from "./assessmentRequest";
import { careSettingLabels, careSettingShape } from "./careSettingRequest";
import { clinicalLabels, clinicalShape } from "./clinicalRequest";

const text = (max: number) => z.string().trim().max(max);

export const VISIT_TYPES = ["rajal", "igd", "ranap"] as const;
export type VisitType = (typeof VISIT_TYPES)[number];

export const VISIT_STATUSES = ["arrived", "in-progress", "finished"] as const;

/** Cara pulang yang didukung simulator (kode SATUSEHAT). */
export const DISCHARGE_DISPOSITIONS = [
  "home",
  "other-hcf",
  "aadvice",
  "exp-lt48h",
  "exp-gt48h",
  "oth",
  // Khusus IGD (Pelayanan IGD v6.1): luka-luka dan bukan gawat darurat.
  "416462003",
  "TK000323",
] as const;

export const diagnosisSchema = z.object({
  code: text(10).transform((value) => value.replace(/\s+/g, "").toUpperCase()),
  name: text(255),
  primary: z.boolean(),
  /** Kosong: diagnosis yang ditegakkan. Kerja dan banding tidak masuk Encounter.diagnosis. */
  certainty: z.enum(["", "provisional", "differential"]).default(""),
  onsetAt: text(16).default(""),
  note: text(500).default(""),
});

/**
 * Isi form kunjungan. Sengaja longgar: isi yang kurang atau salah harus tampil sebagai hasil
 * pemeriksaan (services/simulator/simulation/visitRules.ts), bukan penolakan form.
 */
export const visitFormSchema = z.object({
  visitType: z.enum(VISIT_TYPES).default("rajal"),
  registrationNumber: text(50).min(1, "wajib diisi"),
  patientName: text(255),
  patientIhsNumber: text(64),
  doctorName: text(255),
  practitionerId: text(64),
  locationName: text(255),
  locationId: text(64),
  status: z.enum(VISIT_STATUSES),
  /** Jam memakai "YYYY-MM-DD HH:mm" (WIB) atau kosong. */
  arrivedAt: text(16),
  inProgressAt: text(16),
  finishedAt: text(16),
  dischargeDisposition: z.enum(DISCHARGE_DISPOSITIONS),
  /** Keterangan bebas cara pulang, terutama untuk "Lainnya". */
  dischargeNote: text(500).default(""),
  diagnoses: z.array(diagnosisSchema).max(50),
  ...careSettingShape,
  ...assessmentShape,
  ...clinicalShape,
});

export type VisitForm = z.infer<typeof visitFormSchema>;
export const visitParamsSchema = z.object({ registrationNumber: text(50).min(1) });

/** Tanggal terakhir dikirim, termasuk kedua ujungnya. Tanpa isi: semua tanggal. */
export const visitListQuerySchema = z.object({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});

export type VisitListQuery = z.infer<typeof visitListQuerySchema>;

export const visitLabels = {
  from: "Dari tanggal",
  to: "Sampai tanggal",
  registrationNumber: "No. Registrasi",
  visitType: "Jenis kunjungan",
  status: "Status",
  arrivedAt: "Jam datang",
  inProgressAt: "Jam dilayani",
  finishedAt: "Jam selesai",
  dischargeDisposition: "Cara pulang",
  dischargeNote: "Keterangan pulang",
  diagnoses: "Diagnosis",
  ...careSettingLabels,
  ...assessmentLabels,
  ...clinicalLabels,
};

/** Kunjungan yang sudah dikirim ke staging dari komputer ini. Tidak memuat identitas dari form. */
export const visitRowSchema = z.object({
  registrationNumber: z.string(),
  visitType: z.enum(VISIT_TYPES),
  status: z.enum(VISIT_STATUSES),
  encounterId: z.string(),
  /** Banyaknya data yang tersimpan di staging. */
  count: z.number(),
  pending: z.string().nullable(),
  sentAt: z.string(),
});

export type VisitRow = z.infer<typeof visitRowSchema>;

export const visitListResponse = z.object({ total: z.number(), rows: z.array(visitRowSchema) });

export const nextNumberResponse = z.object({ registrationNumber: z.string() });

export const problemSchema = z.object({
  field: z.string(),
  level: z.enum(["error", "warning"]),
  message: z.string(),
});

export type Problem = z.infer<typeof problemSchema>;

export const flowStepSchema = z.object({
  label: z.string(),
  method: z.enum(["POST", "PUT"]),
  resource: z.string(),
  /** Isi request yang dikirim. */
  payload: z.unknown(),
  url: z.string().optional(),
  httpStatus: z.number().optional(),
  /** Jawaban server apa adanya; pada Periksa berupa jawaban tiruan. */
  response: z.unknown().optional(),
  ok: z.boolean(),
  /**
   * Dibanding pengiriman sebelumnya: baru, isinya berubah, sudah terkirim (dilewati), atau
   * jawabannya dulu hilang tetapi ditemukan lagi di staging (juga dilewati).
   */
  state: z.enum(["new", "update", "sent", "found"]).optional(),
  /** true bila tidak disimpan karena data yang sama sudah ada di staging. */
  skipped: z.boolean().optional(),
  resourceId: z.string().optional(),
  message: z.string().optional(),
  /** Jam request ini dikirim ke staging. */
  sentAt: z.string().optional(),
});

export type FlowStep = z.infer<typeof flowStepSchema>;

/**
 * Kunjungan yang dibuka lagi. `complete: false`: disimpan versi lama aplikasi, jadi sebagian isi
 * formnya kosong. `steps`: semua request yang pernah dikirim beserta response-nya.
 */
export const savedVisitResponse = z.object({
  form: visitFormSchema,
  complete: z.boolean(),
  steps: z.array(flowStepSchema),
});

export const simulationResponse = z.object({
  status: z.enum(["success", "error"]),
  message: z.string(),
  problems: z.array(problemSchema),
  steps: z.array(flowStepSchema),
});

/** Kunjungan yang sudah pernah dikirim; Kirim berikutnya melanjutkan Encounter-nya. */
export const stagingVisitResponse = z.object({
  visit: z
    .object({
      /** Kosong bila jawaban Encounter-nya sendiri yang hilang. */
      encounterId: z.string(),
      status: z.enum(VISIT_STATUSES),
      count: z.number(),
      /** Nama langkah yang jawabannya hilang, jadi belum pasti tersimpan. */
      pending: z.string().nullable(),
    })
    .nullable(),
});

export type StagingVisit = NonNullable<z.infer<typeof stagingVisitResponse>["visit"]>;

export type SimulationResult = z.infer<typeof simulationResponse>;
