/**
 * Integrasi: src/routes/simulator/icd.ts
 * Cakupan: kode, daftar bab, simpanan jawaban, dan kegagalan WHO (tiruan).
 * Di luar cakupan: WHO ICD API sungguhan.
 */
import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { buildApp } from "../../../../src/app";
import type { IcdService } from "../../../../src/services/simulator/icd/icdService";
import { createFakeIcd } from "../../../support/fakes/fakeIcd";

const apps: { close(): Promise<unknown> }[] = [];
async function startApp(icd?: IcdService) {
  const app = await buildApp({ logger: false, staging: null, icd });
  apps.push(app);
  return app;
}
after(() => Promise.all(apps.map((app) => app.close())));

describe("ICD-10 dari WHO", () => {
  // Happy Path: kode lama sering ditulis tanpa titik.
  it("harus memberi kode dan nama resmi, juga untuk kode tanpa titik", async () => {
    const app = await startApp(createFakeIcd().icd);
    const res = await app.inject("/simulator/icd/code/j069");
    assert.deepEqual(res.json(), {
      code: "J06.9",
      name: "Acute upper respiratory infection, unspecified",
    });
  });

  // Happy Path: petugas mencari dari bab sampai kategori.
  it("harus membuka daftar bab, blok, lalu kategori", async () => {
    const app = await startApp(createFakeIcd().icd);
    const tree = async (id = "") => (await app.inject(`/simulator/icd/tree${id}`)).json();
    assert.deepEqual(await tree(), [
      { id: "X", text: "X Diseases of the respiratory system", state: "closed", entry: null },
    ]);
    const categories = await tree("?id=J00-J06");
    assert.equal(categories[0].state, "open");
    assert.equal(categories[0].entry.code, "J00");
    assert.equal(categories[1].state, "closed");
  });

  // Edge Case: setiap klik tidak boleh meminta token baru.
  it("harus memakai ulang token dan jawaban yang sudah ada", async () => {
    const { icd, requests } = createFakeIcd();
    const app = await startApp(icd);
    await app.inject("/simulator/icd/code/J00");
    await app.inject("/simulator/icd/code/J00");
    await app.inject("/simulator/icd/code/J06");
    assert.equal(requests.length, 3);
  });

  // Error Handling: blok bukan diagnosis yang bisa dipakai.
  it("harus menjelaskan kode salah, blok, dan sumber yang belum diatur", async () => {
    const app = await startApp(createFakeIcd().icd);
    assert.equal((await app.inject("/simulator/icd/code/Z00.0")).statusCode, 404);
    assert.equal((await app.inject("/simulator/icd/code/J00-J06")).statusCode, 404);
    assert.equal((await app.inject("/simulator/icd/code/..%2Frahasia")).statusCode, 400);
    assert.equal((await (await startApp()).inject("/simulator/icd/code/J00")).statusCode, 409);
  });

  // External Service: kunci salah dan koneksi putus butuh tindakan berbeda.
  it("harus menjelaskan kredensial yang ditolak dan koneksi yang putus", async () => {
    const message = async (icd: IcdService) =>
      (await (await startApp(icd)).inject("/simulator/icd/tree")).json<{ message: string }>()
        .message;
    assert.match(await message(createFakeIcd({ rejectToken: true }).icd), /WHO_ICD_CLIENT_ID/);
    assert.match(await message(createFakeIcd({ offline: true }).icd), /tidak bisa dihubungi/);
  });
});
