import {
  SatuSehatApiError,
  SatuSehatConfigError,
  SatuSehatValidationError,
} from "@digitalmedika/satusehat";
import { ZodError } from "zod";

type OutcomeIssue = { code?: string; diagnostics?: string; details?: { text?: string } };

/**
 * Alasan gagal yang bisa dibaca pengguna; tidak memuat token atau kredensial.
 * `writing: false` untuk pencarian, yang tidak mungkin menyimpan data.
 */
export function describeSatuSehatError(error: unknown, { writing = true } = {}): string {
  if (error instanceof SatuSehatValidationError) {
    const issues = describeIssues(error.issues);
    if (error.response === undefined) return `Data tidak sesuai aturan SATUSEHAT: ${issues}`;
    return `Data sudah tersimpan di SATUSEHAT${idSuffix(error.response)}, tetapi balasannya tidak dikenali: ${issues}`;
  }
  if (error instanceof ZodError) {
    return `Data tidak sesuai aturan SATUSEHAT: ${describeIssues(error.issues)}`;
  }
  if (error instanceof SatuSehatApiError) {
    return `SATUSEHAT menolak (HTTP ${error.status}): ${describeOutcome(error.response)}`;
  }
  if (error instanceof SatuSehatConfigError) {
    return "Pengaturan SATUSEHAT belum benar.";
  }
  const detail = error instanceof Error ? error.message : String(error);
  if (!writing) return `SATUSEHAT tidak bisa dihubungi (${detail}).`;
  return `Koneksi ke SATUSEHAT terputus (${detail}). Data langkah ini mungkin sudah tersimpan.`;
}

/** ID data yang sudah tersimpan walau balasannya tidak dikenali SDK. */
export function getStoredId(error: unknown): string | undefined {
  if (!(error instanceof SatuSehatValidationError)) return undefined;
  const id = (error.response as { id?: unknown } | null | undefined)?.id;
  return typeof id === "string" ? id : undefined;
}

/** true bila request yang sudah berangkat ini bisa saja tersimpan walau dianggap gagal. */
export function isUncertain(error: unknown): boolean {
  if (error instanceof SatuSehatApiError) return error.status >= 500 || error.status === 408;
  return true;
}

/** SATUSEHAT menolak data yang sama untuk pasien yang sama (RuleNumber 20002). */
export function isDuplicate(error: unknown): boolean {
  return (
    error instanceof SatuSehatApiError &&
    /\b20002\b|found duplicate/i.test(describeOutcome(error.response))
  );
}

function describeIssues(issues: readonly { path: PropertyKey[]; message: string }[]): string {
  return issues
    .slice(0, 5)
    .map((issue) => `${issue.path.map(String).join(".") || "data"}: ${issue.message}`)
    .join("; ");
}

function describeOutcome(response: unknown): string {
  const issues = (response as { issue?: OutcomeIssue[] } | null)?.issue;
  if (!Array.isArray(issues)) return "tanpa penjelasan";
  return issues
    .map((issue) => issue.details?.text ?? issue.diagnostics ?? issue.code ?? "tanpa penjelasan")
    .join("; ");
}

function idSuffix(response: unknown): string {
  const id = (response as { id?: unknown } | null)?.id;
  return typeof id === "string" ? ` (id ${id})` : "";
}
