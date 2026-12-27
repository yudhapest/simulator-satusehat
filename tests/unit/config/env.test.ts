/**
 * Unit: src/config/env.ts
 * Cakupan: nilai bawaan, batas APP_HOST, dan isian lama yang diabaikan.
 * Di luar cakupan: Pengaturan dari layar (lihat routes/simulator/settings).
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseEnv } from "../../../src/config/env";

describe("parseEnv", () => {
  // Happy Path: aplikasi harus bisa dicoba sebelum .env dibuat.
  it("harus jalan tanpa isi apa pun, hanya di komputer ini", () => {
    const env = parseEnv({});
    assert.equal(env.APP_PORT, 3100);
    assert.equal(env.APP_HOST, "127.0.0.1");
  });

  // Security: aplikasi tanpa login tidak boleh terbuka ke jaringan.
  it("harus menolak alamat selain komputer ini", () => {
    assert.throws(() => parseEnv({ APP_HOST: "0.0.0.0" }), /APP_HOST/);
  });

  // Regression: .env lama masih memuat isian database yang sudah tidak dipakai.
  it("harus mengabaikan isian database dari versi lama", () => {
    const env = parseEnv({ DATA_SOURCE: "simrs", DATABASE_URL: "bukan-alamat" });
    assert.equal("DATABASE_URL" in env, false);
  });
});
