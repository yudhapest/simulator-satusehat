/**
 * Unit: src/services/simulator/history/historyService.ts
 * Cakupan: urutan terakhir nomor registrasi per hari.
 * Di luar cakupan: riwayat dan kunjungan tersimpan (routes/simulator/visit).
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { HistoryService } from "../../../../../src/services/simulator/history/historyService";
import {
  nextRegistrationNumber,
  registrationNumberPrefix,
} from "../../../../../src/services/simulator/simulation/registrationNumber";

function nextAfter(sent: string[], now: Date): string {
  const history = new HistoryService(":memory:");
  for (const registrationNumber of sent) {
    history.record({
      ...{ kind: "send", registrationNumber, status: "success" },
      ...{ message: "", problems: [], steps: [] },
    });
  }
  const prefix = registrationNumberPrefix(now);
  const number = nextRegistrationNumber(prefix, history.getLastSequence(prefix));
  history.close();
  return number;
}

describe("nomor registrasi berikutnya", () => {
  const today = new Date(2026, 11, 27, 23, 59);

  // Happy Path: P + tahun, bulan, tanggal + urutan 4 digit.
  it("harus mulai dari 0001 dan naik satu", () => {
    assert.equal(nextAfter([], today), "P2612270001");
    assert.equal(nextAfter(["P2612270001", "P2612270002"], today), "P2612270003");
  });

  // Edge Case: setiap hari mulai lagi dari 0001 walau kemarin sudah banyak.
  it("harus mulai lagi dari 0001 di hari berikutnya", () => {
    assert.equal(nextAfter(["P2612270009"], new Date(2026, 11, 28, 0, 0)), "P2612280001");
  });

  // Edge Case: nomor yang dulu diketik sendiri dan urutan di atas 9999 tidak boleh mengacaukan.
  it("harus mengabaikan bentuk lain dan membandingkan urutan sebagai angka", () => {
    assert.equal(nextAfter(["UJI-1", "P261227ABC", "P2612270007A"], today), "P2612270001");
    assert.equal(nextAfter(["P2612279999", "P26122710000"], today), "P26122710001");
  });
});
