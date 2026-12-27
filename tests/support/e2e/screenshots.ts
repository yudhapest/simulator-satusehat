/**
 * Membuat gambar untuk README di docs/images: `npm run screenshots`.
 * Memakai staging tiruan dan data karangan, jadi tidak ada data dari server sungguhan yang tampil.
 */
import { mkdirSync } from "node:fs";
import { chromium, type Page } from "@playwright/test";
import { buildApp } from "../../../src/app";
import type { SimulationResult, VisitForm } from "../../../src/requests/simulator/visitRequest";
import { createFakeIcd } from "../fakes/fakeIcd";
import { createFakeStaging } from "../fakes/fakeStaging";
import { clinicalForm, emergencyForm, inpatientForm, visitForm } from "../fixtures/visitForms";

const FOLDER = "docs/images";
const PORT = 3198;

const app = await buildApp({
  logger: false,
  staging: createFakeStaging().target,
  icd: createFakeIcd().icd,
});

/** Mengisi Daftar Kunjungan. Mengembalikan nomor registrasinya. */
async function sendVisit(form: VisitForm): Promise<string> {
  const { registrationNumber } = (await app.inject("/simulator/visit/nextNumber")).json<{
    registrationNumber: string;
  }>();
  const payload = { ...form, registrationNumber };
  const res = await app.inject({ method: "POST", url: "/simulator/visit/send", payload });
  const { status, message } = res.json<SimulationResult>();
  if (status !== "success") throw new Error(`${registrationNumber}: ${message}`);
  return registrationNumber;
}

const openVisit = async (page: Page, number: string) => {
  await page.locator(".layout-panel-west .datagrid-body").getByText(number).click();
  await page.locator("#selected_visit", { hasText: `${number} | Di staging` }).waitFor();
};
const openTab = (page: Page, name: string | RegExp) =>
  page.locator(".tabs-inner:visible", { hasText: name }).click();
async function save(page: Page, name: string) {
  await page.mouse.move(0, 0);
  // Menunggu animasi panel EasyUI selesai.
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${FOLDER}/${name}.png` });
}

const browser = await chromium.launch();
try {
  mkdirSync(FOLDER, { recursive: true });
  const simple = await sendVisit(visitForm());
  const outpatient = await sendVisit(clinicalForm());
  const emergency = await sendVisit(emergencyForm());
  await sendVisit(inpatientForm());
  await sendVisit(clinicalForm({ status: "in-progress" }));
  await app.listen({ port: PORT, host: "127.0.0.1" });

  const page = await browser.newPage({
    viewport: { width: 1440, height: 810 },
    deviceScaleFactor: 2,
  });
  await page.goto(`http://127.0.0.1:${PORT}`);

  await openVisit(page, outpatient);
  await save(page, "form-kunjungan");
  await openTab(page, "Laboratorium");
  await save(page, "laboratorium");
  await openTab(page, /^Request$/);
  await save(page, "request-response");

  await openVisit(page, emergency);
  await openTab(page, "Triase");
  await save(page, "igd-triase");

  await openTab(page, "Mapping Field");
  await save(page, "mapping-field");

  // Kesalahan yang umum di SIMRS: kode ICD-10 tanpa titik, IHS dokter kosong, jam terbalik.
  await page.route(`**/simulator/visit/${simple}`, async (route) => {
    const response = await route.fetch();
    const saved = (await response.json()) as { form: VisitForm };
    const diagnoses = saved.form.diagnoses.map((row) => ({ ...row, code: "J069" }));
    const wrong = { diagnoses, practitionerId: "", finishedAt: "2026-12-01 08:15" };
    await route.fulfill({ response, json: { ...saved, form: { ...saved.form, ...wrong } } });
  });
  await openTab(page, "Simulasi Kunjungan");
  await openVisit(page, simple);
  await page.locator("#btn_check").click();
  await page.locator("#result .problems").waitFor();
  await save(page, "pemeriksaan-data");
} finally {
  await browser.close();
  await app.close();
}
