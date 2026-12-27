import dotenv from "dotenv";
import { z } from "zod";

// Test menulis lingkungannya sendiri (tests/support/env/testEnv.ts), jadi .env asli tidak ikut terbaca.
if (process.env.NODE_ENV !== "test") dotenv.config({ quiet: true });

/**
 * Konfigurasi dari .env, divalidasi sekali saat start (fail fast).
 * Kode aplikasi membaca `env.X`, bukan `process.env.X`.
 */
export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  APP_PORT: z.coerce.number().int().min(1).max(65535).default(3100),
  // Aplikasi ini tidak punya login dan menampilkan data pasien, jadi hanya boleh di komputer ini.
  APP_HOST: z
    .enum(["127.0.0.1", "localhost", "::1"], "hanya boleh 127.0.0.1 (aplikasi ini tanpa login)")
    .default("127.0.0.1"),
  /** Zona waktu jam yang diisi di form. */
  APP_TIMEZONE: z.string().trim().min(1).default("Asia/Jakarta"),
  /** Isi Pengaturan dari layar. Bila berkasnya sudah ada, nilai di bawah yang sama diabaikan. */
  SETTINGS_FILE: z.string().trim().min(1).default("storage/settings.json"),
  HISTORY_FILE: z.string().trim().min(1).default("storage/history.sqlite"),
  SATUSEHAT_CLIENT_ID: z.string().trim().default(""),
  SATUSEHAT_CLIENT_SECRET: z.string().trim().default(""),
  SATUSEHAT_ORGANIZATION_ID: z.string().trim().default(""),
  /** WHO ICD API, untuk kode dan nama ICD-10 resmi. Kosong: diagnosis diketik sendiri. */
  WHO_ICD_CLIENT_ID: z.string().trim().default(""),
  WHO_ICD_CLIENT_SECRET: z.string().trim().default(""),
  // Pasien dan dokter uji bawaan staging Kemenkes. Jangan diisi orang sungguhan.
  SATUSEHAT_TEST_PATIENT_IDENTIFIER: z
    .string()
    .trim()
    .default("https://fhir.kemkes.go.id/id/nik|9271060312000001"),
  SATUSEHAT_TEST_PRACTITIONER_IDENTIFIER: z
    .string()
    .trim()
    .default("https://fhir.kemkes.go.id/id/nik|7209061211900001"),
});

export type Env = z.infer<typeof envSchema>;

export function parseEnv(source: Record<string, string | undefined>): Env {
  const parsed = envSchema.safeParse(source);
  if (parsed.success) return parsed.data;
  const problems = parsed.error.issues.map(
    (issue) => `  - ${issue.path.join(".")}: ${issue.message}`
  );
  throw new Error(`Konfigurasi .env tidak valid:\n${problems.join("\n")}`);
}

export const env = parseEnv(process.env);
export const isProduction = env.NODE_ENV === "production";

// Jam proses Node = zona waktu jam di form. Harus diset sebelum ada Date dibuat.
process.env.TZ = env.APP_TIMEZONE;
