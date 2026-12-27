import type { VisitForm } from "../../../src/requests/simulator/visitRequest";
import { visitForm } from "./visitForms";

const two = (value: number) => String(value).padStart(2, "0");
/** Jam relatif terhadap sekarang; tidak pernah mundur ke kemarin. */
function minutesAgo(minutes: number): string {
  const now = new Date();
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const time = new Date(Math.max(midnight.getTime(), now.getTime() - minutes * 60_000));
  const date = `${time.getFullYear()}-${two(time.getMonth() + 1)}-${two(time.getDate())}`;
  return `${date} ${two(time.getHours())}:${two(time.getMinutes())}`;
}

const diagnosis = { name: "Acute upper respiratory infection, unspecified", primary: true };
const finished = () => ({
  arrivedAt: minutesAgo(180),
  inProgressAt: minutesAgo(150),
  finishedAt: minutesAgo(120),
});

/** Kunjungan karangan untuk e2e. Beberapa sengaja salah supaya hasil Periksa yang gagal bisa dicoba. */
export const sampleVisits = (): VisitForm[] => [
  visitForm({ registrationNumber: "LENGKAP", ...finished() }),
  visitForm({
    registrationNumber: "ICD-SALAH",
    ...finished(),
    diagnoses: [{ ...diagnosis, code: "J069" }],
  }),
  visitForm({ registrationNumber: "TANPA-IHS", ...finished(), patientIhsNumber: "" }),
  visitForm({
    registrationNumber: "GAWAT",
    ...finished(),
    visitType: "igd",
    triagedAt: minutesAgo(160),
  }),
  visitForm({ registrationNumber: "INAP", ...finished(), visitType: "ranap", serviceClass: "2" }),
];
