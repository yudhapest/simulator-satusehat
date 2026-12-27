import type { Problem, VisitForm } from "../../../requests/simulator/visitRequest";
import { parseWallClock } from "../../../utils/wallClock";

export const SNOMED = { pattern: /^\d{6,18}$/, label: "SNOMED CT (angka, minimal 6 digit)" };
export const LOINC = { pattern: /^\d{1,7}-\d$/, label: "LOINC (mis. 718-7)" };
export const ICD9 = { pattern: /^\d{2}(\.\d{1,2})?$/, label: "ICD-9-CM (mis. 89.52)" };
export const KFA = { pattern: /^9[23]\d{6}$/, label: "KFA (8 angka, diawali 92 atau 93)" };
/** Panduan tidak menyebut awalan kode alkes, jadi hanya bentuk angkanya yang diperiksa. */
export const KFA_DEVICE = { pattern: /^\d{8,}$/, label: "KFA alkes (angka, minimal 8 digit)" };

export type Checker = ReturnType<typeof createChecker>;

/** Pemeriksaan yang dipakai berulang di setiap bagian data klinis. */
export function createChecker(problems: Problem[]) {
  const add = (level: Problem["level"], field: keyof VisitForm, message: string) =>
    problems.push({ field, level, message });
  const error = (field: keyof VisitForm, message: string) => add("error", field, message);
  const warning = (field: keyof VisitForm, message: string) => add("warning", field, message);

  /** Kode dan nama wajib ada di setiap baris, dan kodenya berbentuk benar. */
  function inspectRow(
    field: keyof VisitForm,
    label: string,
    row: { code: string; name: string },
    index: number,
    system: { pattern: RegExp; label: string }
  ) {
    const where = `${label} baris ${index + 1}`;
    if (!row.code) error(field, `${where}: kode belum diisi.`);
    else if (!system.pattern.test(row.code)) {
      error(field, `${where}: "${row.code}" bukan kode ${system.label}.`);
    }
    if (!row.name) error(field, `${where}: nama belum diisi.`);
  }
  function rejectDuplicates(field: keyof VisitForm, label: string, values: string[]) {
    const repeated = values.filter((value, index) => value && values.indexOf(value) !== index);
    for (const value of new Set(repeated)) error(field, `${label} ${value} ditulis dua kali.`);
  }

  /** Jam yang boleh kosong: bentuknya benar dan tidak mendahului jam sebelumnya. */
  function inspectSequence(
    field: keyof VisitForm,
    where: string,
    times: (readonly [label: string, value: string])[]
  ) {
    let previous: readonly [string, string] | undefined;
    for (const [label, value] of times) {
      if (!value) continue;
      if (!parseWallClock(value)) {
        error(field, `${where}: ${label} "${value}" tidak valid. Gunakan format YYYY-MM-DD HH:mm.`);
      } else if (previous && value < previous[1]) {
        error(field, `${where}: ${label} lebih awal dari ${previous[0]}.`);
      } else previous = [label, value];
    }
  }
  function rejectFuture(
    field: keyof VisitForm,
    where: string,
    times: (readonly [label: string, value: string])[]
  ) {
    const now = new Date();
    for (const [label, value] of times) {
      const time = parseWallClock(value);
      if (time && time > now) error(field, `${where}: ${label} ada di masa depan.`);
    }
  }
  return { error, warning, inspectRow, inspectSequence, rejectDuplicates, rejectFuture };
}

/** Angka biasa seperti "13.5"; selain itu null. */
export function parseNumber(value: string): number | null {
  const text = value.replace(",", ".");
  return /^-?\d+(\.\d+)?$/.test(text) ? Number(text) : null;
}

export function parsePositive(value: string): number | null {
  const number = parseNumber(value);
  return number !== null && number > 0 ? number : null;
}
