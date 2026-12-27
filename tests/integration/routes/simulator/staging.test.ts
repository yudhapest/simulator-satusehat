/**
 * Integrasi: src/routes/simulator/staging.ts
 * Cakupan: Get setiap jenis data, ambil ulang, kegagalan sebagian, dan detail KFA.
 * Di luar cakupan: tabelnya di layar (e2e), server Kemenkes sungguhan.
 */
import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { buildApp } from "../../../../src/app";
import type { KfaDetail } from "../../../../src/requests/simulator/kfaRequest";
import {
  STAGING_RESOURCES,
  type StagingResource,
  type StagingState,
} from "../../../../src/requests/simulator/stagingRequest";
import type { StagingTarget } from "../../../../src/services/simulator/shared/satuSehatTarget";
import {
  TEST_PATIENTS,
  TEST_PRACTITIONERS,
} from "../../../../src/services/simulator/staging/testPeople";
import { createFakeStaging } from "../../../support/fakes/fakeStaging";

const apps: { close(): Promise<unknown> }[] = [];
async function startApp(staging: StagingTarget | null) {
  const app = await buildApp({ logger: false, staging });
  apps.push(app);
  const pull = (resource: StagingResource = "patient") =>
    app.inject({ method: "POST", url: "/simulator/staging/pull", payload: { resource } });
  return { app, pull };
}
after(() => Promise.all(apps.map((app) => app.close())));

describe("Get data staging", () => {
  // Happy Path: Get hanya boleh membaca.
  it("harus mengumpulkan semua jenis data tanpa menulis ke staging", async () => {
    const { target, requests } = createFakeStaging();
    const { app, pull } = await startApp(target);
    const counts: Record<string, number> = {};
    for (const resource of STAGING_RESOURCES) {
      const state = (await pull(resource)).json<StagingState>();
      assert.deepEqual(state.notes, []);
      counts[resource] = state.count;
    }
    assert.deepEqual(counts, {
      location: 1,
      practitioner: 2,
      patient: 1,
      medication: 1000,
      device: 1,
      encounter: 1,
    });
    assert.ok(requests.every((request) => request.method === "GET"));

    const list = await app.inject(
      "/simulator/staging/datagrid?resource=medication&search=uji%20sirup"
    );
    assert.deepEqual(list.json(), {
      total: 1,
      rows: [
        {
          id: "93000003",
          name: "Obat Uji 120 mg/5 mL Sirup",
          template_code: "92000001",
          template_name: "Obat Umum",
          form: null,
          manufacturer: null,
        },
      ],
    });
  });

  // Edge Case: Get ditekan berulang kali.
  it("harus tidak menggandakan data saat ditarik ulang", async () => {
    const { pull } = await startApp(createFakeStaging().target);
    await pull();
    assert.equal((await pull()).json<StagingState>().count, 1);
  });

  // External Service: satu pencarian yang ditolak tidak boleh menggagalkan semuanya.
  it("harus tetap menampilkan dokter uji bila pencarian Encounter ditolak", async () => {
    const { pull } = await startApp(createFakeStaging({ rejectEncounterSearch: true }).target);
    const state = (await pull("practitioner")).json<StagingState>();
    assert.equal(state.count, 1);
    assert.match(state.notes.join(), /Encounter: SATUSEHAT menolak \(HTTP 403\)/);
  });

  // External Service: KFA kadang menjawab halaman kosong walau datanya ada.
  it("harus mengambil ulang halaman KFA yang dijawab kosong", async () => {
    const { pull } = await startApp(createFakeStaging({ emptyKfaPages: true }).target);
    const state = (await pull("medication")).json<StagingState>();
    assert.deepEqual([state.count, state.notes], [1000, []]);
  });

  // External Service: katalog yang tidak lengkap harus disebutkan.
  it("harus memberi tahu bila sebagian katalog KFA gagal diambil", async () => {
    const { pull } = await startApp(
      createFakeStaging({ emptyKfaPages: true, rejectKfaPage: 11 }).target
    );
    const state = (await pull("medication")).json<StagingState>();
    assert.equal(state.count, 999);
    assert.match(state.notes.join(), /baru 1000 dari 1001 data/);
  });

  // Security: hanya NIK uji yang boleh keluar.
  it("harus mencari pasien dan dokter hanya dengan identitas uji", async () => {
    const { target, requests } = createFakeStaging();
    const { pull } = await startApp(target);
    await pull("patient");
    await pull("practitioner");
    const allowed = [
      target.patientIdentifier,
      target.practitionerIdentifier,
      ...TEST_PATIENTS,
      ...TEST_PRACTITIONERS,
    ];
    const searched = requests.flatMap(
      ({ path }) => new URL(path, "http://uji").searchParams.get("identifier") ?? []
    );
    assert.equal(searched.length, 22);
    assert.ok(searched.every((identifier) => allowed.includes(identifier)));
  });

  // Error Handling: tanpa kredensial atau saat masih berjalan.
  it("harus menolak dengan 409 bila kredensial kosong atau masih berjalan", async () => {
    assert.equal((await (await startApp(null)).pull()).statusCode, 409);
    const { pull } = await startApp(createFakeStaging().target);
    const codes = (await Promise.all([pull(), pull()])).map((res) => res.statusCode);
    assert.deepEqual(codes.sort(), [200, 409]);
  });
});

describe("Detail KFA", () => {
  const detail = async (code: string, staging: StagingTarget | null) =>
    (await startApp(staging)).app.inject(`/simulator/staging/product/${code}`);

  // Happy Path: detail KFA memuat HTML dan nilai kosong.
  it("harus mengelompokkan detail obat sebagai teks biasa", async () => {
    const res = await detail("93000001", createFakeStaging().target);
    const { rows, raw } = res.json<KfaDetail>();
    const value = (name: string) => rows.find((row) => row.name === name)?.value;
    assert.equal(value("Bentuk sediaan"), "Tablet (BS066)");
    assert.equal(value("Zat aktif"), "Zat Uji 500 mg (91000001)");
    assert.equal(value("Harga eceran tertinggi (HET)"), "Rp234.000");
    assert.equal(value("Indikasi"), "Infeksi & demam\nNyeri <3 hari\nx");
    // Kosong di KFA tetap terlihat, tetapi kelompok yang seluruhnya kosong tidak.
    assert.equal(value("Pendaftar"), "-");
    assert.ok(!rows.some((row) => /ATC|alat kesehatan/.test(row.group)));
    assert.equal((raw as { nie: string }).nie, "DKL0000000001A1");
  });

  // Error Handling: setiap kegagalan punya pesannya sendiri.
  it("harus menjelaskan kode yang salah, tidak ada, dan staging yang gagal", async () => {
    const { target } = createFakeStaging();
    assert.equal((await detail("abc", target)).statusCode, 400);
    assert.equal((await detail("99999999", target)).statusCode, 404);
    assert.equal((await detail("93000001", null)).statusCode, 409);
    const failing = createFakeStaging({ rejectKfaPage: 1 }).target;
    assert.equal((await detail("93000001", failing)).statusCode, 424);
  });
});
