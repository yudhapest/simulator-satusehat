/**
 * Unit: jam di src/services/simulator/simulation
 * Cakupan: arti setiap jam menurut panduan Kemenkes, jam bawaan bila kosong, dan urutannya.
 * Di luar cakupan: tahap Encounter (visitFlow, careFlows).
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { VisitForm } from "../../../../../src/requests/simulator/visitRequest";
import { inspectClinical } from "../../../../../src/services/simulator/simulation/clinicalRules";
import { createDryRunClient } from "../../../../../src/services/simulator/simulation/dryRunClient";
import { runVisitFlow } from "../../../../../src/services/simulator/simulation/visitFlow";
import { inspectVisit } from "../../../../../src/services/simulator/simulation/visitRules";
import { clinicalForm, emergencyForm } from "../../../../support/fixtures/visitForms";

const place = { id: "11111111-1111-4111-8111-111111111111", name: "Lokasi Uji" };
const identity = {
  organizationId: "ORG-UJI",
  registrationNumber: "SIM-1",
  patient: { id: "P-UJI", name: "Pasien Uji" },
  practitioner: { id: "D-UJI", name: "Dokter Uji" },
  location: place,
  moves: [],
  waitingLocation: place,
  doctors: [],
};
const DAY = "2026-12-01";
/** Jam WIB di layar menjadi UTC di request. */
const utc = (clock: string) => new Date(`${DAY}T${clock}:00+07:00`).toISOString();
const run = async (form: VisitForm) => {
  const { failed, steps } = await runVisitFlow(createDryRunClient(), identity, form);
  assert.equal(failed, false, JSON.stringify(steps.at(-1)));
  /** Nilai satu kolom waktu, dalam UTC. */
  return (label: string, path: string) => {
    const step = steps.find((row) => row.label.startsWith(label));
    assert.ok(step, `Langkah "${label}" tidak ada`);
    const value = path
      .split(".")
      .reduce<unknown>((item, key) => (item as Record<string, unknown>)?.[key], step.payload);
    return typeof value === "string" ? new Date(value).toISOString() : undefined;
  };
};
const errors = (form: VisitForm) =>
  [...inspectVisit(form), ...inspectClinical(form)]
    .filter((problem) => problem.level === "error")
    .map((problem) => problem.message);

type Grid = "labOrders" | "radiologies" | "prescriptions" | "devices";
/** Mengisi jam pada baris pertama satu tabel; jam ditulis tanpa tanggal. */
const withTimes = (grid: Grid, times: Record<string, string>, base = clinicalForm()) =>
  ({
    ...base,
    [grid]: base[grid].map((row) => ({
      ...row,
      ...Object.fromEntries(Object.entries(times).map(([key, clock]) => [key, `${DAY} ${clock}`])),
    })),
  }) as VisitForm;

describe("jam di setiap resource", () => {
  // Happy Path: lab punya delapan jam dengan arti berbeda.
  it("harus memakai arti jam laboratorium menurut panduan", async () => {
    const form = withTimes("labOrders", {
      ...{ orderedAt: "08:31", collectedAt: "08:35", fixedAt: "08:36", transportedAt: "08:38" },
      ...{ receivedAt: "08:40", processedAt: "08:42", resultedAt: "08:50" },
      resultReceivedAt: "08:55",
    });
    assert.deepEqual(errors(form), []);
    const time = await run(form);
    assert.equal(time("Permintaan lab", "authoredOn"), utc("08:31"));
    assert.equal(time("Spesimen", "collection.collectedDateTime"), utc("08:35"));
    assert.equal(time("Spesimen", "processing.0.timeDateTime"), utc("08:36"));
    assert.equal(time("Spesimen", "receivedTime"), utc("08:40"));
    assert.equal(time("Spesimen", "processing.1.timeDateTime"), utc("08:42"));
    for (const label of ["Hasil lab", "Laporan lab"]) {
      assert.equal(time(label, "effectiveDateTime"), utc("08:50"));
      assert.equal(time(label, "issued"), utc("08:55"));
    }
  });

  // Happy Path: obat ditulis, disiapkan, dan diserahkan di jam berbeda.
  it("harus memisahkan jam resep, penyiapan, penyerahan, dan pemakaian", async () => {
    const handover = { orderedAt: "08:45", preparedAt: "09:05", handedOverAt: "09:15" };
    const medicine = withTimes("prescriptions", handover);
    const form = withTimes(
      "devices",
      { ...handover, usedFrom: "09:15", usedUntil: "09:45" },
      { ...medicine, prescriptionReviewedAt: `${DAY} 08:50` }
    );
    assert.deepEqual(errors(form), []);
    const time = await run(form);
    assert.equal(time("Resep", "authoredOn"), utc("08:45"));
    assert.equal(time("Pengkajian resep", "authored"), utc("08:50"));
    assert.equal(time("Permintaan alkes", "authoredOn"), utc("08:45"));
    for (const label of ["Penyerahan obat", "Penyerahan alkes"]) {
      assert.equal(time(label, "whenPrepared"), utc("09:05"));
      assert.equal(time(label, "whenHandedOver"), utc("09:15"));
    }
    assert.equal(time("Pemakaian alkes", "timingPeriod.start"), utc("09:15"));
    assert.equal(time("Pemakaian alkes", "timingPeriod.end"), utc("09:45"));
  });

  // Happy Path: setiap pemeriksaan punya jamnya sendiri.
  it("harus memakai jam anamnesis, periksa, radiologi, dan diagnosis masing-masing", async () => {
    const form = {
      ...withTimes("radiologies", {
        orderedAt: "08:32",
        scheduledAt: "08:40",
        resultedAt: "08:52",
      }),
      anamnesisAt: `${DAY} 08:20`,
      physicalExamAt: `${DAY} 08:25`,
      diagnosedAt: `${DAY} 08:55`,
    };
    assert.deepEqual(errors(form), []);
    const time = await run(form);
    assert.equal(time("Keluhan", "recordedDate"), utc("08:20"));
    assert.equal(time("Denyut nadi", "effectiveDateTime"), utc("08:25"));
    assert.equal(time("Permintaan radiologi", "authoredOn"), utc("08:32"));
    assert.equal(time("Permintaan radiologi", "occurrenceDateTime"), utc("08:40"));
    assert.equal(time("Diagnosis", "recordedDate"), utc("08:55"));
  });

  // Edge Case: SIMRS sering hanya punya jam datang dan selesai.
  it("harus tetap berurutan bila jam rincinya kosong", async () => {
    const time = await run(clinicalForm());
    assert.equal(time("Resep", "authoredOn"), utc("08:30"));
    assert.equal(time("Penyerahan obat", "whenPrepared"), utc("09:00"));
    assert.equal(time("Penyerahan obat", "whenHandedOver"), utc("09:00"));
    assert.equal(time("Hasil lab", "issued"), utc("09:00"));

    const late = await run(withTimes("prescriptions", { preparedAt: "09:20" }));
    assert.equal(late("Penyerahan obat", "whenHandedOver"), utc("09:20"));
  });

  // Edge Case: resep yang ditulis lebih awal masih mungkin benar.
  it("harus hanya memberi catatan bila resep ditulis sebelum pasien masuk", () => {
    const form = withTimes("prescriptions", { orderedAt: "07:00" });
    assert.deepEqual(errors(form), []);
    const notes = inspectClinical(form).map((problem) => problem.message);
    assert.match(notes.join("\n"), /Resep baris 1: ditulis sebelum pasien datang/);
  });

  // Error Handling: jam yang mustahil ditolak SATUSEHAT.
  it("harus menolak jam yang terbalik, di luar kunjungan, atau di masa depan", () => {
    const form = clinicalForm();
    const rejected = (value: VisitForm, message: RegExp) =>
      assert.match(errors(value).join("\n"), message);
    rejected(
      withTimes("prescriptions", { preparedAt: "09:20", handedOverAt: "09:10" }),
      /jam diserahkan lebih awal dari jam disiapkan/
    );
    rejected(
      withTimes("labOrders", { resultedAt: "08:50", resultReceivedAt: "08:40" }),
      /jam hasil diterima lebih awal dari jam hasil keluar/
    );
    rejected(withTimes("devices", { usedUntil: "09:00" }), /jam mulai dipakai belum diisi/);
    rejected({ ...form, physicalExamAt: `${DAY} 07:00` }, /Pemeriksaan fisik.*jam datang/);
    rejected({ ...form, diagnosedAt: `${DAY} 10:00` }, /Diagnosis.*jam selesai kunjungan/);
    rejected(
      {
        ...form,
        prescriptions: form.prescriptions.map((row) => ({
          ...row,
          handedOverAt: "2999-01-01 08:00",
        })),
      },
      /jam diserahkan ada di masa depan/
    );
  });

  // Regression: dua cara pulang baru hanya berlaku untuk IGD.
  it("harus mengirim cara pulang khusus IGD v6.1 dan menolaknya di rawat jalan", async () => {
    for (const dischargeDisposition of ["416462003", "TK000323"] as const) {
      const form = emergencyForm({ dischargeDisposition, dischargeNote: "", followUp: "" });
      assert.deepEqual(errors(form), []);
      const { steps } = await runVisitFlow(createDryRunClient(), identity, form);
      assert.match(JSON.stringify(steps.at(-1)?.payload), new RegExp(dischargeDisposition));
      assert.match(errors(clinicalForm({ dischargeDisposition })).join(), /hanya ada di IGD/);
    }
  });
});
