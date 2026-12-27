import dayjs from "dayjs";

/** Awalan nomor registrasi satu hari: "P" + tahun, bulan, tanggal, mis. 27 Desember 2026 → "P261227". */
export function registrationNumberPrefix(date: Date): string {
  return `P${dayjs(date).format("YYMMDD")}`;
}

/** Nomor berikutnya: awalan + urutan minimal 4 digit, dari urutan terakhir hari itu. */
export function nextRegistrationNumber(prefix: string, lastSequence: number): string {
  return prefix + String(lastSequence + 1).padStart(4, "0");
}
