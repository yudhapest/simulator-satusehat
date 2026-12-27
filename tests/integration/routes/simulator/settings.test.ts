/**
 * Integrasi: src/routes/simulator/settings.ts
 * Cakupan: simpan, rahasia, server produksi, berkas lama, dan tes koneksi yang belum lengkap.
 * Berkasnya di folder sementara (tests/support/env/testEnv.ts).
 * Di luar cakupan: sambungan ke server sungguhan.
 */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import { buildApp } from "../../../../src/app";
import { env } from "../../../../src/config/env";
import type { SettingsBody } from "../../../../src/requests/simulator/settingsRequest";
import { createSatuSehatTargets } from "../../../../src/services/simulator/shared/satuSehatTarget";
import { visitForm } from "../../../support/fixtures/visitForms";

const SECRET = "rahasia-uji-123";
const account = { clientId: "id-uji", clientSecret: SECRET, organizationId: "ORG-UJI" };
const body = (change: Partial<SettingsBody> = {}): SettingsBody => ({
  satusehat: {
    environment: "staging",
    staging: account,
    production: { ...account, organizationId: "ORG-PROD" },
  },
  icd: { clientId: "who-uji", clientSecret: SECRET },
  dicom: { host: "", port: 11112, calledAe: "", callingAe: "SIMULATOR" },
  ...change,
});

const apps: { close(): Promise<unknown> }[] = [];
let restarts = 0;
async function startApp() {
  const app = await buildApp({ logger: false, restart: () => (restarts += 1) });
  apps.push(app);
  return app;
}
const save = async (payload: SettingsBody) =>
  (await startApp()).inject({ method: "PUT", url: "/simulator/settings", payload });

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
  rmSync(path.dirname(env.SETTINGS_FILE), { recursive: true, force: true });
});

describe("Pengaturan", () => {
  // Happy Path: pengaturan baru berlaku tanpa menjalankan ulang.
  it("harus tersimpan, dirakit ulang, dan dipakai aplikasi berikutnya", async () => {
    restarts = 0;
    assert.equal((await save(body())).statusCode, 200);
    assert.equal(restarts, 1);
    const page = await (await startApp()).inject("/");
    assert.match(page.body, /Server staging, untuk Get dan Kirim/);
    assert.match(page.body, /data-can-send="true"/);
  });

  // Security: rahasia tidak pernah keluar lewat layar, dan berkasnya hanya untuk akun ini.
  it("harus tidak pernah mengirim rahasia ke layar", async () => {
    await save(body());
    const app = await startApp();
    for (const url of ["/", "/simulator/settings", "/health"]) {
      assert.doesNotMatch((await app.inject(url)).body, new RegExp(SECRET));
    }
    const view = (await app.inject("/simulator/settings")).json();
    assert.equal(view.icd.hasClientSecret, true);
    assert.equal(statSync(env.SETTINGS_FILE).mode & 0o777, 0o600);
  });

  // Security: Kirim tidak boleh mungkin ke produksi.
  it("harus mematikan Kirim bila servernya produksi", async () => {
    const { satusehat } = body();
    await save(body({ satusehat: { ...satusehat, environment: "production" } }));
    const app = await startApp();
    assert.match((await app.inject("/")).body, /Produksi \(hanya baca\)/);
    for (const url of ["/simulator/visit/send", "/simulator/dicom/report"]) {
      const payload = url.endsWith("send")
        ? visitForm()
        : { accession: "A", result: "", conclusion: "" };
      const res = await app.inject({ method: "POST", url, payload });
      assert.equal(res.statusCode, 409, url);
    }
    const targets = createSatuSehatTargets(
      { environment: "production", staging: account, production: account },
      { patientIdentifier: "", practitionerIdentifier: "" }
    );
    assert.equal(targets.staging, null);
    assert.equal(targets.directory?.production, true);
  });

  // Edge Case: rahasia tidak dikirim ke layar, jadi null berarti tidak diubah.
  it("harus mempertahankan rahasia yang null dan mengosongkan yang teks kosong", async () => {
    await save(body());
    const { satusehat, icd } = body();
    const staging = { ...account, clientSecret: "" };
    await save(body({ satusehat: { ...satusehat, staging }, icd: { ...icd, clientSecret: null } }));
    const saved = JSON.parse(readFileSync(env.SETTINGS_FILE, "utf8"));
    assert.equal(saved.satusehat.staging.clientSecret, "");
    assert.equal(saved.icd.clientSecret, SECRET);
  });

  // Error Handling: pesan harus menyebut isian yang salah.
  it("harus menolak port yang salah dengan nama isiannya", async () => {
    const { dicom } = body();
    const res = await save(body({ dicom: { ...dicom, port: 99999 } }));
    assert.equal(res.statusCode, 400);
    assert.match(res.json().message, /Port/);
  });

  // Regression: berkas dari versi lama masih memuat bagian database.
  it("harus tetap membaca pengaturan lama dan tidak menyimpan lagi bagian database-nya", async () => {
    mkdirSync(path.dirname(env.SETTINGS_FILE), { recursive: true });
    writeFileSync(env.SETTINGS_FILE, JSON.stringify({ ...body(), simrs: { password: SECRET } }));
    const page = await (await startApp()).inject("/");
    assert.match(page.body, /data-can-send="true"/);
    await save(body());
    assert.equal("simrs" in JSON.parse(readFileSync(env.SETTINGS_FILE, "utf8")), false);
  });

  // Error Handling: tes koneksi tidak boleh gagal tanpa alasan.
  it("harus menjelaskan isian yang kurang saat test koneksi", async () => {
    const app = await startApp();
    const test = async (target: string) => {
      const settings = body({ icd: { clientId: "", clientSecret: "" } });
      const payload = { target, settings };
      const res = await app.inject({ method: "POST", url: "/simulator/settings/test", payload });
      return res.json<{ ok: boolean; message: string }>();
    };
    assert.match((await test("icd")).message, /wajib diisi/);
    assert.match((await test("dicom")).message, /Tujuan DICOM belum diisi/);
  });
});
