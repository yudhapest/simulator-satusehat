/**
 * Unit: src/services/simulator/simulation/visitRules.ts
 * Cakupan: jam, status, diagnosis, dan ID SATUSEHAT.
 * Di luar cakupan: data klinis (clinicalFlow) dan jam rinci (timeline).
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  inspectIdentity,
  inspectVisit,
} from "../../../../../src/services/simulator/simulation/visitRules";
import { visitForm } from "../../../../support/fixtures/visitForms";

const NOW = new Date("2026-12-26T12:00:00+07:00");
const fields = (problems: { field: string }[]) => problems.map((problem) => problem.field);

describe("inspectVisit", () => {
  // Happy Path: data yang benar tidak boleh menghasilkan masalah palsu.
  it("harus menerima kunjungan selesai yang lengkap", () => {
    assert.deepEqual(inspectVisit(visitForm(), NOW), []);
    assert.deepEqual(inspectIdentity(visitForm()), []);
  });

  // Happy Path: pasien baru datang belum punya jam lain.
  it("harus menerima kunjungan baru datang tanpa diagnosis dan jam lain", () => {
    const form = visitForm({ status: "arrived", inProgressAt: "", finishedAt: "", diagnoses: [] });
    assert.deepEqual(inspectVisit(form, NOW), []);
  });

  // Edge Case: jam selesai sebelum datang ditolak SATUSEHAT.
  it("harus menolak waktu yang mundur", () => {
    const form = visitForm({ finishedAt: "2026-12-01 08:10" });
    assert.deepEqual(fields(inspectVisit(form, NOW)), ["finishedAt"]);
  });

  // Edge Case: SATUSEHAT tidak menerima tanggal sebelum 3 Juni 2014.
  it("harus menolak waktu sebelum batas terlama SATUSEHAT", () => {
    const problems = inspectVisit(visitForm({ arrivedAt: "2014-06-02 23:59" }));
    assert.ok(problems.some(({ message }) => message.includes("3 Juni 2014")));
    const allowed = inspectVisit(visitForm({ arrivedAt: "2014-06-03 00:00" }));
    assert.deepEqual(allowed, []);
  });

  // Edge Case: salah pilih tahun atau bulan.
  it("harus menolak waktu di masa depan", () => {
    const form = visitForm({ finishedAt: "2026-12-27 09:00" });
    assert.deepEqual(fields(inspectVisit(form, NOW)), ["finishedAt"]);
  });

  // Edge Case: 31 Februari tidak boleh bergeser menjadi Maret.
  it("harus menolak tanggal yang tidak ada di kalender", () => {
    const form = visitForm({ status: "arrived", arrivedAt: "2026-02-31 08:00", diagnoses: [] });
    assert.deepEqual(fields(inspectVisit(form, NOW)), ["arrivedAt"]);
  });

  // Error Handling: Encounter selesai wajib punya semua jamnya.
  it("harus meminta jam dilayani dan jam selesai pada kunjungan selesai", () => {
    const form = visitForm({ inProgressAt: "", finishedAt: "" });
    assert.deepEqual(fields(inspectVisit(form, NOW)), ["inProgressAt", "finishedAt"]);
  });

  // Error Handling: Encounter selesai wajib punya satu diagnosis primer.
  it("harus meminta tepat satu diagnosis primer pada kunjungan selesai", () => {
    const [diagnosis] = visitForm().diagnoses;
    assert.ok(diagnosis);
    const second = { ...diagnosis, code: "R05" };
    for (const diagnoses of [[], [{ ...diagnosis, primary: false }], [diagnosis, second]]) {
      assert.deepEqual(fields(inspectVisit(visitForm({ diagnoses }), NOW)), ["diagnoses"]);
    }
  });

  // Error Handling: kode ICD-10 lama sering tersimpan tanpa titik.
  it("harus menjelaskan kode ICD-10 tanpa titik", () => {
    const form = visitForm({ diagnoses: [{ code: "J069", name: "ISPA", primary: true }] });
    const [problem] = inspectVisit(form, NOW);
    assert.equal(problem?.level, "error");
    assert.match(problem?.message ?? "", /J06\.9/);
  });

  // Error Handling: diagnosis ganda membuat Condition ganda.
  it("harus menolak kode ganda dan nama diagnosis kosong", () => {
    const diagnosis = { code: "R05", name: "Cough", primary: true };
    const form = visitForm({ diagnoses: [diagnosis, { code: "R05", name: "", primary: false }] });
    assert.equal(inspectVisit(form, NOW).length, 2);
  });

  // Edge Case: diagnosis baru dikirim saat kunjungan selesai.
  it("harus memperingatkan diagnosis yang belum akan dikirim", () => {
    const form = visitForm({ status: "in-progress", finishedAt: "" });
    assert.deepEqual(
      inspectVisit(form, NOW).map((problem) => problem.level),
      ["warning"]
    );
  });
});

describe("inspectIdentity", () => {
  // Error Handling: tanpa ID tidak ada yang bisa dirujuk.
  it("harus melaporkan ID SATUSEHAT yang kosong", () => {
    const form = visitForm({ patientIhsNumber: "", practitionerId: "", locationId: "" });
    assert.deepEqual(fields(inspectIdentity(form)), [
      "patientIhsNumber",
      "practitionerId",
      "locationId",
    ]);
  });

  // Security: NIK di kolom nomor IHS akan ikut terkirim.
  it("harus mengenali NIK yang tersimpan di kolom nomor IHS", () => {
    const [problem] = inspectIdentity(visitForm({ practitionerId: "3318000000000001" }));
    assert.equal(problem?.field, "practitionerId");
    assert.match(problem?.message ?? "", /NIK/);
  });
});
