/**
 * E2E: halaman simulator
 * Cakupan: form tiap jenis pasien, Lihat Request, Kirim ke staging tiruan, Data Staging,
 * mapping, Pengaturan, dan Uji PACS.
 * Di luar cakupan: aturan isi dan susunan FHIR (unit), server Kemenkes sungguhan.
 */
import { expect, test, type Page } from "@playwright/test";
import type { z } from "zod";
import { visitFormSchema, type VisitRow } from "../../../src/requests/simulator/visitRequest";
import { sampleVisits } from "../../support/fixtures/sampleVisits";

let pageErrors: string[];

test.beforeEach(async ({ page }) => {
  pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.stack ?? error.message));
  page.on("response", (res) => {
    if (res.status() >= 400) pageErrors.push(`${res.status()} ${res.url()}`);
  });
  await serveSamples(page);
  await page.goto("/");
});
test.afterEach(async ({ page }) => {
  // Daftar bisa masih dimuat ulang saat test selesai.
  await page.unrouteAll({ behavior: "wait" });
  expect(pageErrors).toEqual([]);
});

/** Menambahkan kunjungan contoh ke daftar, seolah sudah pernah dikirim. Selebihnya server asli. */
async function serveSamples(page: Page) {
  const samples = sampleVisits();
  await page.route("**/simulator/visit/datagrid*", async (route) => {
    const response = await route.fetch();
    const { rows: sent } = (await response.json()) as { rows: VisitRow[] };
    const rows = samples.map(({ registrationNumber, visitType, status }) => ({
      ...{ registrationNumber, visitType, status },
      ...{ encounterId: "contoh", count: 1, sentAt: "2026-12-01 09:00" },
    }));
    const names = rows.map((row) => row.registrationNumber);
    const others = sent.filter((row) => !names.includes(row.registrationNumber));
    await route.fulfill({ response, json: { total: 0, rows: [...rows, ...others] } });
  });
  for (const form of samples) {
    await page.route(`**/simulator/visit/${form.registrationNumber}`, (route) =>
      route.fulfill({ json: { form, complete: true } })
    );
  }
}
async function openVisit(page: Page, number: string) {
  await page
    .locator(".layout-panel-west .datagrid-body")
    .getByText(number, { exact: true })
    .click();
  await expect(page.locator("#selected_visit")).toContainText(number);
}
/** Nomor registrasinya dibuat server: P + tahun, bulan, tanggal + urutan. */
async function openNewVisit(page: Page): Promise<string> {
  await page.locator("#btn_visit_new").click();
  await expect(page.locator("#selected_visit")).toContainText(/^P\d{10}/);
  return page.locator("#f_registrationNumber + .textbox .textbox-text").inputValue();
}
const inputTab = (page: Page, name: string) =>
  page.locator("#input_tabs > .tabs-header .tabs-inner", { hasText: name }).click();
/** Mengisi satu sel pada baris yang sedang diedit. */
const fillCell = (page: Page, grid: string, field: string, value: string) =>
  page
    .locator(`.datagrid:has(#g_${grid}) .datagrid-row-editing td[field=${field}] .textbox-text`)
    .first()
    .fill(value);
const addRow = (page: Page, grid: string) =>
  page.locator(`.datagrid:has(#g_${grid}) .datagrid-toolbar .l-btn`, { hasText: "Tambah" }).click();
/** Mengetik kode dan namanya pada baris yang sedang diedit. */
async function typeCode(page: Page, grid: string, code: string, name: string) {
  await fillCell(page, grid, "code", code);
  await fillCell(page, grid, "name", name);
}
/** Memilih kode dari daftar untuk baris yang sedang diedit. */
async function pickCell(page: Page, grid: string, name: string) {
  await page
    .locator(`.datagrid:has(#g_${grid}) .datagrid-row-editing td[field=code] .icon-search`)
    .click();
  const dialog = page.locator(".window:visible", { hasText: "Pilih " });
  await dialog.getByText(name).dblclick();
  await expect(dialog).toHaveCount(0);
}
/** Menekan Lihat Request, lalu mengembalikan isi form yang diterima server. */
async function checkForm(page: Page): Promise<unknown> {
  const sent = page.waitForRequest("**/simulator/visit/check");
  await page.locator("#btn_check").click();
  return (await sent).postDataJSON();
}
/** Pemberitahuan di pojok kanan. */
const notice = (page: Page) => page.locator(".window", { has: page.locator(".notice") });
const result = (page: Page) => page.locator("#result .result-message");

// Happy Path: alur yang paling sering dipakai.
test("harus memeriksa kunjungan lengkap dan mencatat riwayat", async ({ page }) => {
  await openVisit(page, "LENGKAP");
  await page.locator("#btn_check").click();
  await expect(result(page)).toContainText("Data lengkap");
  await expect(page.locator("#result .result > .panel")).toHaveCount(5);
  await page.screenshot({ path: "tests/support/e2e/.output/hasil.png" });

  await page.locator(".tabs-title", { hasText: "Riwayat" }).click();
  await expect(page.locator("#page_tabs").getByText("Berhasil").first()).toBeVisible();
});

// Error Handling: petugas harus bisa membetulkan sendiri dari pesannya.
test("harus menampilkan masalah lalu lolos setelah diagnosis diperbaiki", async ({ page }) => {
  await openVisit(page, "ICD-SALAH");
  await page.locator("#btn_check").click();
  await expect(page.locator("#result")).toContainText("harus memakai titik: J06.9");

  await page.locator(".tabs-title", { hasText: /^Input$/ }).click();
  await inputTab(page, "Diagnosis");
  await page.locator(".datagrid-body").getByText("J069", { exact: true }).click();
  await fillCell(page, "diagnoses", "code", "J06.9");
  await page.screenshot({ path: "tests/support/e2e/.output/diagnosis.png" });
  await page.locator("#btn_check").click();
  await expect(result(page)).toContainText("Data lengkap");
});

// Security: data staging tidak bisa dihapus, jadi tidak boleh terkirim tanpa persetujuan.
test("harus meminta persetujuan sebelum mengirim ke staging", async ({ page }) => {
  await openVisit(page, "TANPA-IHS");
  await page.screenshot({ path: "tests/support/e2e/.output/form.png" });
  await page.locator("#btn_check").click();
  // Tanpa nomor IHS, Lihat Request menolak dan Kirim menyebutkan alasannya.
  await page.locator("#btn_send").click();
  await expect(page.locator(".messager-window")).toContainText("Pasien belum punya nomor IHS");
  await page.locator(".messager-window .l-btn").first().click();
  await openVisit(page, "LENGKAP");
  await page.locator("#btn_send").click();
  await expect(page.locator(".messager-window")).toContainText("tidak bisa dihapus");
  await page.screenshot({ path: "tests/support/e2e/.output/konfirmasi.png" });
  await page.locator(".messager-window .l-btn").first().click();
  await expect(result(page)).toContainText("Semua 5 langkah tersimpan");
  await expect(page.locator("#result")).toContainText("HTTP 200");
  await expect(page.locator("#selected_visit")).toContainText("Di staging: Selesai");
  await expect(notice(page)).toContainText("Berhasil dikirim");
  await page.screenshot({ path: "tests/support/e2e/.output/terkirim.png" });
  // Kirim lagi tanpa perubahan tidak menumpuk data.
  await page.locator("#btn_send").click();
  await expect(page.locator(".messager-window")).toContainText("sudah ada di staging");
  await page.locator(".messager-window .l-btn").first().click();
  await page.locator("#btn_visit_delete").click();
  await page.locator(".messager-window .l-btn").first().click();
  await expect(notice(page)).toContainText("LENGKAP sudah dihapus dari daftar");
  await expect(page.locator("#selected_visit")).not.toContainText("Di staging");
});

// Error Handling: kiriman yang ditolak harus terlihat, lalu hilang sendiri, dan alasannya tampil sebagai teks.
test("harus memberi tahu saat pengiriman ditolak atau server tidak menjawab", async ({ page }) => {
  await openVisit(page, "LENGKAP");
  const reason = "SATUSEHAT menolak (HTTP 400): <b>aturan uji</b>";
  const step = { label: "Daftar kunjungan", method: "POST", resource: "Encounter", payload: {} };
  await page.route("**/simulator/visit/send", (route) =>
    route.fulfill({
      json: {
        ...{ status: "error", message: "Berhenti di langkah 1.", problems: [] },
        steps: [{ ...step, httpStatus: 400, ok: false, state: "new", message: reason }],
      },
    })
  );
  const send = async () => {
    await page.locator("#btn_send").click();
    await page.locator(".messager-window .l-btn", { hasText: "Kirim" }).click();
  };
  await send();
  await expect(notice(page)).toContainText("Gagal dikirim");
  await expect(notice(page)).toContainText(reason);
  await page.waitForTimeout(600);
  await page.screenshot({ path: "tests/support/e2e/.output/gagal.png" });
  // Di kanan bawah, tetapi tidak menutupi tombol Kirim.
  const box = (await notice(page).boundingBox())!;
  const button = (await page.locator("#btn_send").boundingBox())!;
  expect(box.y).toBeGreaterThan(400);
  expect(box.y + box.height).toBeLessThanOrEqual(button.y);
  // Hilang sendiri.
  await expect(notice(page)).toHaveCount(0, { timeout: 12_000 });

  await page.route("**/simulator/visit/send", (route) => route.abort());
  await send();
  await expect(notice(page)).toContainText("Aplikasi tidak menjawab");
  await expect(notice(page)).toHaveCount(1);
  // Diganti di tengah animasi tidak boleh membuat EasyUI error.
  await page.evaluate(async () => {
    // @ts-expect-error jQuery dan EasyUI dimuat halaman.
    const { App } = window;
    for (let index = 0; index < 8; index++) {
      App.notify(index % 2 ? "error" : "success", "Uji", `Pesan ${index}`);
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
  });
  await expect(notice(page)).toHaveCount(1);
  await expect(notice(page)).toContainText("Pesan 7");
  await page.waitForTimeout(600);
});

// Regression: JSON panjang dulu terpotong dan tidak bisa digulir.
test("harus menampilkan request tanpa mengirim", async ({ page }) => {
  await openVisit(page, "LENGKAP");
  await page.locator("#btn_check").click();
  const first = page.locator("#result .result > .panel").first();
  await expect(first).toContainText("Request");
  await expect(first).toContainText("POST https://api-satusehat-stg");
  await expect(first).toContainText("Response tampil di sini setelah Kirim ke Staging");
  // Regression: JSON panjang dulu terpotong dan tidak bisa digulir.
  const json = first.locator(".json").first();
  await json.hover();
  await page.mouse.wheel(0, 5000);
  await expect
    .poll(() =>
      json.evaluate(
        (el) => el.scrollTop > 0 && el.scrollTop + el.clientHeight + 2 >= el.scrollHeight
      )
    )
    .toBe(true);
  expect((await first.locator(".json-url").first().boundingBox())?.height).toBeLessThan(50);
  await page.screenshot({ path: "tests/support/e2e/.output/gulir.png" });
});

// Edge Case: hasil periksa lama tidak berlaku untuk isi yang sudah diubah.
test("harus memeriksa ulang form yang berubah sebelum mengirim", async ({ page }) => {
  await openVisit(page, "LENGKAP");
  await page.locator("#btn_check").click();
  await expect(result(page)).toContainText("Data lengkap");
  await page.locator(".tabs-title", { hasText: /^Input$/ }).click();
  await page.locator("#f_finishedAt + .textbox .combo-arrow").click();
  await page.locator(".datebox-button a:visible", { hasText: "Kosongkan" }).click();
  await expect(page.locator("#f_finishedAt + .textbox .textbox-text")).toHaveValue("");
  await page.locator("#btn_send").click();
  await expect(page.locator(".messager-window")).toContainText("Jam selesai belum diisi");
});

// Happy Path: kunjungan baru mendapat nomor registrasi urut tanpa diketik.
test("harus bisa mengisi kunjungan secara manual", async ({ page }) => {
  await openNewVisit(page);
  await expect(page.locator("#f_registrationNumber + .textbox .textbox-text")).not.toBeEditable();
  await page.locator("#btn_check").click();
  await expect(result(page)).toContainText("belum siap dikirim");
  await page.screenshot({ path: "tests/support/e2e/.output/manual.png" });
});

// Happy Path: rajal, IGD, dan ranap punya isian yang berbeda.
test("harus menyesuaikan form dengan jenis pasien yang dipilih", async ({ page }) => {
  await openNewVisit(page);
  const type = page.locator("#f_visitType");
  const triageTab = page.locator("#input_tabs > .tabs-header .tabs-inner", { hasText: "Triase" });
  const triagedAt = page.locator("#f_triagedAt + .textbox");
  const serviceClass = page.locator("#f_serviceClass + .textbox");
  const checked = type.locator(".radiobutton-inner:visible");
  await expect(triageTab).toBeHidden();
  await expect(checked).toHaveCount(1);

  await type.getByText("IGD", { exact: true }).click();
  await expect(triageTab).toBeVisible();
  await expect(triagedAt).toBeVisible();
  await expect(serviceClass).toBeHidden();
  await expect(checked).toHaveCount(1);
  await page.screenshot({ path: "tests/support/e2e/.output/jenis-igd.png" });

  await type.getByText("Rawat inap", { exact: true }).click();
  await expect(triageTab).toBeHidden();
  await expect(triagedAt).toBeHidden();
  await expect(serviceClass).toBeVisible();
  await page.screenshot({ path: "tests/support/e2e/.output/jenis-ranap.png" });

  expect(await checkForm(page)).toMatchObject({ visitType: "ranap" });

  await page.locator("#main_tabs > .tabs-header .tabs-inner", { hasText: /^Input$/ }).click();
  await type.getByText("Rawat jalan", { exact: true }).click();
  await expect(checked).toHaveCount(1);
  await expect(serviceClass).toBeHidden();

  // Kunjungan dari daftar memilih jenisnya sendiri.
  await type.getByText("IGD", { exact: true }).click();
  await openVisit(page, "LENGKAP");
  await expect(triageTab).toBeHidden();
  await expect(checked).toHaveCount(1);
});

// Happy Path: nama produk berisi HTML harus tampil sebagai teks.
test("harus mengambil data staging dan membuka detail obat", async ({ page }) => {
  await page.locator(".tabs-title", { hasText: "Data Staging" }).click();
  const get = page.locator("#page_tabs .l-btn:visible", { hasText: "Get" });
  await page.locator(".tabs-inner", { hasText: "Practitioner" }).click();
  await get.click();
  await expect(page.locator(".toolbar:visible")).toContainText("2 data, diambil");
  await page.screenshot({ path: "tests/support/e2e/.output/staging.png" });
  await page.locator(".tabs-inner", { hasText: "Obat" }).click();
  await get.click();
  await expect(page.getByText("<b>Obat Uji</b> 500 mg Tablet")).toBeVisible();

  await page.getByText("<b>Obat Uji</b> 500 mg Tablet").dblclick();
  const detail = page.locator(".window:visible", { hasText: "Detail Obat 93000001" });
  await expect(detail).toContainText("Zat Uji 500 mg (91000001)");
  await page.screenshot({ path: "tests/support/e2e/.output/detail-obat.png" });
  await detail.locator(".tabs-title", { hasText: "JSON KFA" }).click();
  await expect(detail.locator(".json")).toContainText('"nie": "DKL0000000001A1"');
  await detail.locator(".l-btn", { hasText: "Tutup" }).click();
});

// Happy Path: nama dan nomor IHS harus berasal dari orang yang sama.
test("harus mengisi pasien di form langsung dari staging", async ({ page }) => {
  await openNewVisit(page);
  await page.locator("#f_patientName + .textbox .textbox-button").click();
  const dialog = page.locator(".window:visible", { hasText: "Pilih Pasien" });
  await dialog.getByText("PASIEN-UJI", { exact: true }).click();
  await page.screenshot({ path: "tests/support/e2e/.output/pilih.png" });
  await dialog.locator(".l-btn", { hasText: "Pilih" }).click();
  await expect(page.locator("#f_patientIhsNumber + .textbox .textbox-text")).toHaveValue(
    "PASIEN-UJI"
  );
});

// Edge Case: layar sempit tidak boleh memotong form.
test("harus tetap bisa dipakai di layar ponsel", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await page.screenshot({ path: "tests/support/e2e/.output/ponsel-daftar.png" });
  await openVisit(page, "LENGKAP");
  await expect(page.locator("#f_patientName + .textbox")).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: "tests/support/e2e/.output/ponsel-form.png" });
  await page.locator("#btn_check").click();
  await expect(result(page)).toContainText("Data lengkap");
  await page.screenshot({ path: "tests/support/e2e/.output/ponsel-request.png" });
  const overflow = await page.evaluate<number>("document.body.scrollWidth - window.innerWidth");
  expect(overflow).toBeLessThanOrEqual(0);
});

// Happy Path: kode tanpa titik harus bisa diganti dengan kode resmi.
test("harus memilih dan membetulkan diagnosis memakai ICD-10 WHO", async ({ page }) => {
  await openVisit(page, "ICD-SALAH");
  await inputTab(page, "Diagnosis");
  const rows = page.locator(".datagrid:has(#g_diagnoses) .datagrid-view2 .datagrid-body");
  await page.locator("#btn_icd_names").click();
  await expect(rows).toContainText("J06.9");

  await page.locator("#btn_icd_pick").click();
  const dialog = page.locator(".window:visible", { hasText: "Pilih ICD-10" });
  await dialog.getByText("X Diseases of the respiratory system").dblclick();
  await dialog.getByText("J00-J06 Acute upper").dblclick();
  await expect(dialog.getByText("J00 <i>Acute</i> nasopharyngitis")).toBeVisible();
  await page.screenshot({ path: "tests/support/e2e/.output/icd.png" });
  await dialog.getByText("J00 <i>Acute</i> nasopharyngitis").dblclick();
  await expect(rows).toContainText("<i>Acute</i> nasopharyngitis");
  await expect(rows.locator("tr.datagrid-row")).toHaveCount(2);
});

// Happy Path: isian setiap tab harus sampai ke request-nya.
test("harus mengisi tab klinis dan menampilkan request-nya", async ({ page }) => {
  await openVisit(page, "LENGKAP");
  const shot = (name: string) =>
    page.screenshot({ path: `tests/support/e2e/.output/tab-${name}.png` });
  await shot("pendaftaran");

  await inputTab(page, "Anamnesis");
  await addRow(page, "complaints");
  await pickCell(page, "complaints", "Cough");
  await shot("anamnesis");

  await inputTab(page, "Pemeriksaan");
  await page.locator("#f_temperature + .textbox .textbox-text").fill("36,8");
  await addRow(page, "examFindings");
  await fillCell(page, "examFindings", "finding", "Simetris");
  await shot("pemeriksaan");

  await inputTab(page, "Laboratorium");
  await addRow(page, "labOrders");
  await typeCode(page, "labOrders", "58410-2", "CBC panel - Blood by Automated count");
  await addRow(page, "labResults");
  await typeCode(page, "labResults", "718-7", "Hemoglobin [Mass/volume] in Blood");
  await fillCell(page, "labResults", "value", "13.5");
  await fillCell(page, "labResults", "unit", "g/dL");
  await shot("lab");

  await inputTab(page, "Radiologi");
  await addRow(page, "radiologies");
  await typeCode(page, "radiologies", "36643-5", "XR Chest 2 Views");
  await fillCell(page, "radiologies", "result", "Normal");
  await shot("radiologi");

  await inputTab(page, "Diagnosis");
  await shot("diagnosis");

  await inputTab(page, "Farmasi");
  await addRow(page, "prescriptions");
  await pickCell(page, "prescriptions", "Obat Uji 120 mg");
  await fillCell(page, "prescriptions", "days", "5");
  await fillCell(page, "prescriptions", "quantity", "15");
  await shot("farmasi");

  await inputTab(page, "Alkes");
  await addRow(page, "devices");
  await pickCell(page, "devices", "Kursi Roda Uji");
  await shot("alkes");

  await inputTab(page, "Pulang");
  await page.locator("#f_prognosis + .combo .combo-arrow").click();
  await page.locator(".combobox-item:visible", { hasText: "Baik" }).click();
  await shot("pulang");

  expect(await checkForm(page)).toMatchObject({ prescriptions: [{ dispensed: true }] });
  await expect(result(page)).toContainText("Data lengkap");
  for (const resource of [
    "Specimen",
    "DiagnosticReport",
    "MedicationDispense",
    "DeviceDispense",
    "ClinicalImpression",
  ]) {
    await expect(page.locator("#result")).toContainText(`(POST ${resource})`);
  }
  await shot("request");

  // Kunjungan lain tidak boleh mewarisi isian klinis sebelumnya.
  await openVisit(page, "TANPA-IHS");
  expect(await checkForm(page)).toMatchObject({ complaints: [], prognosis: "" });
});

// Error Handling: nilai medis salah ketik tidak boleh masuk.
test("harus menolak isian angka dan tanggal yang tidak masuk akal", async ({ page }) => {
  await openVisit(page, "LENGKAP");
  const input = (name: string) => page.locator(`#f_${name} + .textbox .textbox-text`);
  await expect(input("arrivedAt")).toHaveValue(/^\d{4}-\d\d-\d\d \d\d:\d\d$/);
  await expect(input("arrivedAt")).not.toBeEditable();
  await page.locator("#f_arrivedAt + .textbox .combo-arrow").click();
  const calendar = page.locator(".combo-p:visible");
  await expect(calendar.locator(".calendar-today")).not.toHaveClass(/calendar-disabled/);
  await page.screenshot({ path: "tests/support/e2e/.output/kalender.png" });
  // Bulan depan seluruhnya di masa depan.
  await calendar.locator(".calendar-nextmonth").click();
  await calendar.locator(".calendar-nextyear").click();
  await expect(calendar.locator(".calendar-day:not(.calendar-disabled)")).toHaveCount(0);
  await calendar.locator("a", { hasText: "Tutup" }).click();

  await inputTab(page, "Pemeriksaan");
  await input("temperature").pressSequentially("3x6,,8c");
  await input("heartRate").pressSequentially("8a0.5");
  await input("heartRate").press("Tab");
  await expect(input("temperature")).toHaveValue("36.8");
  await expect(input("heartRate")).toHaveValue("80.5");

  await inputTab(page, "Farmasi");
  await addRow(page, "prescriptions");
  const days = page.locator(".datagrid-row-editing td[field=days] .textbox-text");
  await days.pressSequentially("1.5 hari");
  await expect(days).toHaveValue("15");
});

// Happy Path: kode KFA dipilih dari katalog, bukan diketik.
test("harus mengambil obat resep dari staging", async ({ page }) => {
  await openNewVisit(page);
  await inputTab(page, "Farmasi");
  await page.locator("#btn_drug_pick").click();
  const dialog = page.locator(".window:visible", { hasText: "Pilih Obat" });
  await dialog.getByText("<b>Obat Uji</b> 500 mg Tablet").dblclick();
  await expect(
    page.locator(
      ".datagrid:has(#g_prescriptions) .datagrid-row-editing td[field=code] .textbox-text"
    )
  ).toHaveValue("93000001");
});

/** Memilih isi combobox form menurut nama isiannya. */
async function choose(page: Page, name: string, text: string) {
  await page.locator(`#f_${name} + .combo .combo-arrow`).click();
  await page.locator(".combobox-item:visible").getByText(text, { exact: true }).click();
}

// Happy Path: IGD punya tahap triase sebelum dilayani.
test("harus menjalankan alur IGD dari triase sampai dokumen triase", async ({ page }) => {
  await openVisit(page, "GAWAT");
  await expect(page.locator("#f_triagedAt + .textbox")).toBeVisible();
  await expect(page.locator("#f_serviceClass + .textbox")).toBeHidden();
  await page.screenshot({ path: "tests/support/e2e/.output/igd-pendaftaran.png" });

  await inputTab(page, "Triase");
  await choose(page, "arrivalTransport", "Ambulans");
  await choose(page, "triageLevel", "Urgent");
  await choose(page, "triageCategory", "Kuning");
  await page.locator("#f_airway + .textbox .textbox-text").fill("Bebas");
  await page.screenshot({ path: "tests/support/e2e/.output/igd-triase.png" });
  await page.locator("#btn_check").click();
  await expect(result(page)).toContainText("Data lengkap");
  for (const label of ["Triase (PUT Encounter)", "Penilaian ABCDE", "Dokumen triase"]) {
    await expect(page.locator("#result")).toContainText(label);
  }
});

// Happy Path: bagian resume medis berasal dari banyak tab.
test("harus mengisi nyeri, operasi, racikan, dan diet sampai resume medis", async ({ page }) => {
  const shot = (name: string) =>
    page.screenshot({ path: `tests/support/e2e/.output/baru-${name}.png` });
  const fill = (name: string, value: string) =>
    page.locator(`#f_${name} + .textbox .textbox-text`).fill(value);
  await openVisit(page, "LENGKAP");
  const [from, to] = await page.evaluate(() =>
    ["inProgressAt", "finishedAt"].map((name) =>
      // @ts-expect-error jQuery dan EasyUI dimuat halaman.
      String(window.$(`#f_${name}`).datetimebox("getValue"))
    )
  );

  await inputTab(page, "Pemeriksaan");
  await choose(page, "pain", "Ya");
  await choose(page, "painScale", "Bayi (NIPS)");
  await expect(page.locator("#f_nipsCry + .textbox")).toBeVisible();
  await expect(page.locator("#f_painScore + .textbox")).toBeHidden();
  await shot("nips");
  await choose(page, "painScale", "Angka 0-10 (NRS)");
  await fill("painScore", "4");
  await choose(page, "fallScale", "Morse (dewasa), 0-125");
  await fill("fallScore", "50");
  await shot("nyeri");

  await inputTab(page, "Operasi");
  await page.evaluate(
    ([start, end]) => {
      // @ts-expect-error jQuery dan EasyUI dimuat halaman.
      const { $ } = window;
      $("#f_surgeryStartedAt").datetimebox("setValue", start);
      $("#f_surgeryEndedAt").datetimebox("setValue", end);
    },
    [from, to]
  );
  await fill("surgeryCode", "47.09");
  await fill("surgeryName", "Other appendectomy");
  await page.locator("#f_surgeryDescription + .textbox textarea").first().fill("Uraian uji");
  await shot("operasi");

  await inputTab(page, "Farmasi");
  await addRow(page, "compounds");
  await fillCell(page, "compounds", "name", "Puyer uji");
  await fillCell(page, "compounds", "days", "3");
  await fillCell(page, "compounds", "quantity", "9");
  await addRow(page, "compoundIngredients");
  await fillCell(page, "compoundIngredients", "code", "91000001");
  await fillCell(page, "compoundIngredients", "name", "Zat uji");
  await fillCell(page, "compoundIngredients", "amount", "150");
  await fillCell(page, "compoundIngredients", "productCode", "93000001");
  await fillCell(page, "compoundIngredients", "productName", "Produk uji");
  await fillCell(page, "compoundIngredients", "productAmount", "3");
  await shot("racikan");

  await inputTab(page, "Diet");
  await addRow(page, "dietItems");
  await pickCell(page, "dietItems", "Low sodium diet");
  await shot("diet");
  await inputTab(page, "Pulang");
  await shot("pulang");

  await page.locator("#btn_check").click();
  await expect(result(page)).toContainText("Data lengkap");
  for (const step of [
    ...["Skala nyeri", "Risiko jatuh", "Laporan operasi", "Resep racikan Puyer uji"],
    ...["Penyerahan obat racikan Puyer uji", "Rekomendasi diet", "Resume medis"],
  ]) {
    await expect(page.locator("#result")).toContainText(step);
  }
  await shot("request");
});

// Happy Path: ranap punya pindah ruang dan pemberian obat.
test("harus menjalankan rawat inap dengan pindah ruang dan pemberian obat", async ({ page }) => {
  await openVisit(page, "INAP");
  await expect(page.locator("#input_tabs .tabs-title", { hasText: "Triase" })).toBeHidden();
  await expect(page.locator("#f_inProgressAt").locator("..")).toContainText("Jam masuk kamar");
  await addRow(page, "moves");
  await page
    .locator(".datagrid:has(#g_moves) .datagrid-row-editing td[field=locationName] .icon-search")
    .click();
  const dialog = page.locator(".window:visible", { hasText: "Pilih Location" });
  await dialog.getByText("Lokasi Uji").dblclick();
  await expect(
    page.locator(".datagrid-row-editing td[field=locationId] .textbox-text")
  ).toHaveValue("99999999-9999-4999-8999-999999999999");
  await page.locator(".datagrid-row-editing td[field=at] .combo-arrow").click();
  await page.locator(".datebox-button a:visible", { hasText: /^OK$|^Ok$/ }).click();
  await page.screenshot({ path: "tests/support/e2e/.output/ranap-pendaftaran.png" });
  // Jam pindah "sekarang" setelah jam pulang contoh, jadi tanggal pulangnya dikosongkan.
  await choose(page, "status", "Dilayani");

  await inputTab(page, "Farmasi");
  await addRow(page, "prescriptions");
  await pickCell(page, "prescriptions", "Obat Uji 120 mg");
  await fillCell(page, "prescriptions", "days", "5");
  await fillCell(page, "prescriptions", "quantity", "15");
  await page.locator("#btn_review_ok").click();
  await addRow(page, "administrations");
  await page.screenshot({ path: "tests/support/e2e/.output/ranap-farmasi.png", fullPage: true });
  await page.locator("#btn_check").click();
  await expect(result(page)).toContainText("Data lengkap");
  for (const label of ["Pindah ruang", "QuestionnaireResponse", "MedicationAdministration"]) {
    await expect(page.locator("#result")).toContainText(label);
  }
});

// Security: rahasia yang tersimpan tidak boleh tampil di layar.
test("harus menampilkan Pengaturan tanpa rahasia dan menguji koneksi", async ({ page }) => {
  await page.locator("#btn_settings").click();
  const dialog = page.locator(".window:visible", { hasText: "Pengaturan" });
  await expect(dialog).toContainText("Produksi hanya untuk melihat data");
  await page.screenshot({ path: "tests/support/e2e/.output/pengaturan.png" });
  await dialog.locator(".tabs-title", { hasText: "WHO ICD" }).click();
  await dialog.locator(".l-btn:visible", { hasText: "Test Koneksi" }).click();
  await expect(dialog).toContainText("Client ID dan client secret WHO wajib diisi");
  await page.screenshot({ path: "tests/support/e2e/.output/pengaturan-who.png" });
  await dialog.locator(".tabs-title", { hasText: "PACS" }).click();
  await page.screenshot({ path: "tests/support/e2e/.output/pengaturan-pacs.png" });
  await dialog.locator(".l-btn", { hasText: "Batal" }).click();
  await expect(dialog).toHaveCount(0);
});

// Happy Path: gambar dicocokkan lewat accession number dari permintaan yang terkirim.
test("harus menghubungkan permintaan radiologi yang terkirim ke Uji PACS", async ({ page }) => {
  await openVisit(page, "LENGKAP");
  await inputTab(page, "Radiologi");
  await choose(page, "pregnancy", "Tidak hamil");
  await addRow(page, "radiologies");
  await typeCode(page, "radiologies", "36643-5", "XR Chest 2 Views");
  await page.screenshot({ path: "tests/support/e2e/.output/radiologi.png" });
  await page.locator("#btn_check").click();
  await page.locator("#btn_send").click();
  await page.locator(".messager-window .l-btn").first().click();
  await expect(result(page)).toContainText("tersimpan");

  await page.locator(".tabs-title", { hasText: /^Input$/ }).click();
  await page.locator("#btn_dicom").click();
  const dialog = page.locator(".window:visible", { hasText: "Uji PACS" });
  await expect(dialog.locator(".combo .textbox-text").first()).toHaveValue(/SIM-/);
  await dialog.locator(".l-btn", { hasText: "Cari ImagingStudy" }).click();
  await expect(dialog).toContainText("ImagingStudy belum ada");
  await page.screenshot({ path: "tests/support/e2e/.output/uji-pacs.png" });
});

// Edge Case: pilihan di layar yang tidak dikenal server baru ketahuan saat dikirim.
test("harus menawarkan pilihan yang sama dengan skema server", async ({ page }) => {
  await openVisit(page, "LENGKAP");
  const form = await page.evaluate(() => {
    // @ts-expect-error jQuery dan EasyUI dimuat halaman.
    const { $, App } = window;
    type Choice = [string, string];
    const values = (options: Choice[] | Record<string, string>) =>
      (Array.isArray(options) ? options.map(([value]) => value) : Object.keys(options)) as string[];
    type Column = { field: string; options?: unknown };
    type Grid = { columns: Column[]; booleans?: string[]; fixedRows?: Record<string, string>[] };
    const { textboxes, comboboxes, grids } = App.clinical as {
      textboxes: Record<string, unknown>;
      comboboxes: Record<string, { options: Choice[]; multiple?: boolean }>;
      grids: Record<string, Grid & { fixedRows?: { key?: string } }>;
    };
    return {
      ids: $("[id^=f_], [id^=g_]")
        .toArray()
        .map(({ id }: { id: string }) => id.slice(2))
        .filter((id: string) => /^[a-zA-Z]+$/.test(id)) as string[],
      names: [textboxes, comboboxes, grids].flatMap((group) => Object.keys(group)),
      choices: Object.entries(comboboxes).map(([name, { options, multiple }]) => ({
        name,
        multiple: Boolean(multiple),
        values: values(options),
      })),
      cells: Object.entries(grids).flatMap(([name, { columns, booleans = [], fixedRows }]) => [
        ...columns
          .filter(({ field, options }) => options && typeof options === "object" && field)
          .filter(({ field }) => !booleans.includes(field))
          .map(({ field, options }) => ({ name, field, values: values(options as Choice[]) })),
        ...(fixedRows?.key
          ? [
              {
                name,
                field: fixedRows.key,
                values: fixedRows.map((row) => row[fixedRows.key as string] ?? ""),
              },
            ]
          : []),
      ]),
    };
  });

  const shape: Record<string, z.ZodType> = visitFormSchema.shape;
  // Setiap isian di skema ada di layar, dan sebaliknya.
  expect(form.ids.toSorted()).toEqual(Object.keys(shape).toSorted());
  for (const name of form.names) expect(form.ids).toContain(name);
  for (const { name, multiple, values } of form.choices) {
    for (const value of values) {
      const { success } = shape[name]!.safeParse(multiple ? [value] : value);
      expect(success, `${name}: "${value}" ditolak server`).toBe(true);
    }
  }
  for (const { name, field, values } of form.cells) {
    for (const value of values) {
      const parsed = shape[name]!.safeParse([{ [field]: value }]);
      const rejected = parsed.error?.issues.some((issue) => issue.path.at(-1) === field) ?? false;
      expect(rejected, `${name}.${field}: "${value}" ditolak server`).toBe(false);
    }
  }
});

/** Memilih isi sel pilihan pada baris yang sedang diedit. */
async function chooseCell(page: Page, grid: string, field: string, text: string) {
  await page
    .locator(`.datagrid:has(#g_${grid}) .datagrid-row-editing td[field=${field}] .combo-arrow`)
    .click();
  await page.locator(".combobox-item:visible", { hasText: text }).first().click();
}
const fillField = (page: Page, name: string, value: string) =>
  page.locator(`#f_${name} + .textbox .textbox-text`).first().fill(value);

// Happy Path: hasil skrining dan laporan tindakan harus sampai ke request.
test("harus mengisi skrining IGD, tindakan, rasional, dan risiko", async ({ page }) => {
  const shot = (name: string) =>
    page.screenshot({ path: `tests/support/e2e/.output/audit-${name}.png` });
  await openVisit(page, "GAWAT");
  await choose(page, "serviceType", "Gawat darurat");
  await choose(page, "facilityNovelty", "Baru");
  await page.locator(".datagrid:has(#g_doctors)").scrollIntoViewIfNeeded();
  await shot("pendaftaran");

  await inputTab(page, "Triase");
  await choose(page, "triageLevel", "Urgent");
  await choose(page, "triageCategory", "Kuning");
  await fillField(page, "nortonScore", "14");
  for (const question of ["Berat badan turun tanpa diinginkan", "Asupan makan berkurang"]) {
    await page.locator(".datagrid-body:visible").getByText(question).first().click();
    await chooseCell(page, "screeningAnswers", "answer", "Ya");
  }
  await fillField(page, "nutritionScore", "3");
  await shot("skrining");

  await inputTab(page, "Pemeriksaan");
  await choose(page, "psychological", "Cemas");
  await fillField(page, "goal", "Nyeri berkurang");
  await shot("pemeriksaan");

  await inputTab(page, "Diagnosis");
  await fillField(page, "clinicalRationale", "Sesuai gejala dan pemeriksaan");
  await choose(page, "riskType", "Risiko perdarahan");
  await fillField(page, "riskOutcomeName", "Hemorrhage");
  await fillField(page, "riskOutcomeCode", "50960005");
  await shot("diagnosis");

  await inputTab(page, "Tindakan");
  await addRow(page, "procedures");
  await typeCode(page, "procedures", "89.52", "Electrocardiogram");
  await chooseCell(page, "procedures", "exam", "EKG");
  await addRow(page, "procedureResults");
  await chooseCell(page, "procedureResults", "procedureCode", "89.52");
  await fillCell(page, "procedureResults", "value", "Ya");
  await fillField(page, "procedureReportCode", "89.52");
  await page.locator(".datagrid-body:visible").getByText("Indikasi", { exact: true }).click();
  await page
    .locator(".datagrid:has(#g_procedureReport) .datagrid-row-editing td[field=text] textarea")
    .first()
    .fill("Nyeri dada");
  await shot("tindakan");

  await page.locator("#btn_check").click();
  await shot("hasil");
  await expect(result(page)).toContainText("Data lengkap");
  for (const label of [
    ...["Skala Norton", "Skrining gizi dewasa", "Status psikologis", "Tujuan perawatan"],
    ...["Permintaan tindakan 89.52", "Hasil EKG", "Laporan tindakan"],
    ...["Rasional klinis", "Penilaian risiko", "Resume medis"],
  ]) {
    await expect(page.locator("#result")).toContainText(label);
  }
});

// Happy Path: DPJP dan ruang bisa berganti selama dirawat.
test("harus mencatat pergantian DPJP dan tempat menunggu rawat inap", async ({ page }) => {
  await openVisit(page, "INAP");
  await fillField(page, "waitingLocationName", "Ruang tunggu");
  await fillField(page, "waitingLocationId", "55555555-5555-4555-8555-555555555555");
  await addRow(page, "doctors");
  await page
    .locator(".datagrid:has(#g_doctors) .datagrid-row-editing td[field=doctorName] .icon-search")
    .click();
  const dialog = page.locator(".window:visible", { hasText: "Pilih Practitioner" });
  await dialog.locator(".datagrid-body:visible .datagrid-row").first().dblclick();
  await expect(
    page.locator(".datagrid-row-editing td[field=practitionerId] .textbox-text")
  ).not.toHaveValue("");
  await page.locator(".datagrid-row-editing td[field=at] .combo-arrow").click();
  await page.locator(".datebox-button a:visible", { hasText: /^OK$|^Ok$/ }).click();
  await choose(page, "status", "Dilayani");
  await page.screenshot({ path: "tests/support/e2e/.output/audit-ranap.png" });
  await page.locator("#btn_check").click();
  await expect(result(page)).toContainText("Data lengkap");
  await expect(page.locator("#result")).toContainText("Pergantian DPJP");
});

// Regression: data klinis dulu tidak terkirim selama Status masih Datang.
test("harus melanjutkan Encounter dari Datang ke anamnesis", async ({ page }) => {
  const number = await openNewVisit(page);
  const now = await page.evaluate(() => {
    // @ts-expect-error jQuery dan EasyUI dimuat halaman.
    const { $, App } = window;
    const values = {
      patientName: "Contoh Lanjutan",
      patientIhsNumber: "P00000000009",
      doctorName: "dr. Contoh",
      practitionerId: "10000000009",
      locationName: "Poli Uji",
      locationId: "11111111-1111-4111-8111-111111111111",
    };
    for (const [name, value] of Object.entries(values)) {
      $(`#f_${name}`).textbox("setValue", value);
    }
    const time = App.fields.dateTime.formatter(new Date()) as string;
    $("#f_arrivedAt").datetimebox("setValue", time);
    return time;
  });
  await page.locator("#btn_send").click();
  await expect(page.locator(".messager-window")).toContainText("Encounter baru");
  await page.locator(".messager-window .l-btn").first().click();
  await expect(page.locator("#selected_visit")).toContainText("Di staging: Datang, 1 data");

  await page.locator(".tabs-title", { hasText: /^Input$/ }).click();
  await inputTab(page, "Anamnesis");
  await addRow(page, "complaints");
  await pickCell(page, "complaints", "Demam");
  await page.locator("#btn_send").click();
  await expect(page.locator(".messager-window")).toContainText("Ubah ke Dilayani");
  await page.screenshot({ path: "tests/support/e2e/.output/lanjut-status.png" });
  await page.locator(".messager-window .l-btn", { hasText: "Ubah ke Dilayani" }).click();
  await expect(page.locator(".messager-window")).toContainText("2 request");
  await expect(page.locator(".messager-window")).toContainText("melanjutkan Encounter");
  await page.screenshot({ path: "tests/support/e2e/.output/lanjut-konfirmasi.png" });
  await page.locator(".messager-window .l-btn", { hasText: "Kirim" }).click();
  await expect(result(page)).toContainText("2 langkah baru tersimpan di Encounter yang sama");
  await expect(page.locator("#selected_visit")).toContainText("Di staging: Dilayani, 2 data");
  await page.screenshot({ path: "tests/support/e2e/.output/lanjut-hasil.png" });

  // Muncul di daftar, dan isinya kembali saat dibuka lagi dengan identitas uji.
  await page.reload();
  await openVisit(page, number);
  await expect(page.locator("#selected_visit")).toContainText("Di staging: Dilayani, 2 data");
  await expect(page.locator("#f_arrivedAt + .textbox .textbox-text")).toHaveValue(now);
  await expect(page.locator("#f_patientIhsNumber + .textbox .textbox-text")).toHaveValue(
    "PASIEN-UJI"
  );
  await inputTab(page, "Anamnesis");
  await expect(page.locator(".datagrid:has(#g_complaints) .datagrid-view2")).toContainText("Fever");
  // Request dan response-nya juga kembali.
  await page.locator("#main_tabs .tabs-title", { hasText: /^Request$/ }).click();
  await expect(result(page)).toContainText("3 request tersimpan di staging");
  await expect(page.locator("#result .exchange").first()).toContainText("HTTP 200 | 20");
  await page.screenshot({ path: "tests/support/e2e/.output/dibuka-lagi.png" });
  await page.locator("#btn_check").click();
  await expect(result(page)).toContainText("Semua sudah ada di staging");
  await page
    .locator("#result .panel-tool .panel-tool-collapse, #result .panel-tool-expand")
    .first()
    .click();
  await expect(page.locator("#result .exchange").first()).toContainText("HTTP 200 | 20");
  await page.screenshot({ path: "tests/support/e2e/.output/periksa-lagi.png" });
  await page.screenshot({ path: "tests/support/e2e/.output/daftar-terkirim.png" });
  // Nomor yang sudah terkirim tidak dipakai lagi.
  await page.locator("#btn_visit_new").click();
  await expect(page.locator("#f_registrationNumber + .textbox .textbox-text")).toHaveValue(
    `P${Number(number.slice(1)) + 1}`
  );

  // Daftar disaring menurut tanggal terakhir dikirim; bawaannya hari ini.
  const list = page.locator(".layout-panel-west .datagrid-body");
  const choosePeriod = async (name: string) => {
    await page.locator("#visit_period + .combo .combo-arrow").click();
    await page.locator(".combobox-item:visible", { hasText: name }).click();
  };
  await expect(page.locator("#visit_period + .combo .textbox-text")).toHaveValue("Hari ini");
  await choosePeriod("Kemarin");
  await expect(list.getByText(number, { exact: true })).toHaveCount(0);
  await choosePeriod("Pilih tanggal");
  await expect(list.getByText(number, { exact: true })).toBeVisible();
  await page.screenshot({ path: "tests/support/e2e/.output/daftar-tanggal.png" });
  await choosePeriod("Hari ini");

  // Hapus hanya untuk kunjungan yang dibuka, dan formnya ikut ditutup.
  const remove = page.locator("#btn_visit_delete");
  await expect(remove).toHaveClass(/l-btn-disabled/);
  await openVisit(page, number);
  await expect(remove).not.toHaveClass(/l-btn-disabled/);
  await remove.click();
  await expect(page.locator(".messager-window")).toContainText("tetap ada di staging");
  await page.screenshot({ path: "tests/support/e2e/.output/hapus.png" });
  await page.locator(".messager-window .l-btn", { hasText: "Hapus" }).click();
  await expect(list.getByText(number, { exact: true })).toHaveCount(0);
  await expect(page.locator("#form_empty")).toBeVisible();
  await expect(page.locator("#selected_visit")).toHaveText("Belum ada kunjungan dipilih.");
  await expect(remove).toHaveClass(/l-btn-disabled/);
});

// Happy Path: setiap isian harus menyebut semua field FHIR yang diisinya.
test("harus menampilkan resource dan field FHIR setiap isian", async ({ page }) => {
  await openNewVisit(page);
  const arrived = page.locator("#f_arrivedAt").locator("..").locator(".fhir");
  await expect(arrived).toContainText("Encounter.period.start");
  await expect(arrived).toContainText("Encounter.statusHistory.period.start");
  // Setiap isian punya keterangan, juga yang ada di tab lain.
  const missing = await page.evaluate(() => {
    // @ts-expect-error jQuery dan EasyUI dimuat halaman.
    const { $, App } = window;
    const names = Object.keys(App.mapping as object).filter((name) => $(`#f_${name}`).length);
    return names.filter((name) => !$(`#f_${name}`).parent().children(".fhir").text());
  });
  expect(missing).toEqual([]);

  // Tabel yang belum berisi menjelaskan langkahnya, di atas penggulirnya.
  await inputTab(page, "Radiologi");
  const radiology = page.locator(".datagrid:has(#g_radiologies)");
  await expect(radiology.locator(".empty-state")).toContainText("Belum ada data");
  await page.screenshot({ path: "tests/support/e2e/.output/tabel-kosong.png" });
  await radiology.locator(".l-btn", { hasText: "Tambah" }).click();
  await expect(radiology.locator(".empty-state")).toHaveCount(0);
  await page.screenshot({ path: "tests/support/e2e/.output/tabel-isi.png" });

  await inputTab(page, "Laboratorium");
  await page.locator(".datagrid:has(#g_labResults) .l-btn", { hasText: "Mapping" }).click();
  const dialog = page.locator(".window:visible", { hasText: "Mapping " });
  await expect(dialog).toContainText("valueQuantity.value");
  await page.screenshot({ path: "tests/support/e2e/.output/mapping-tabel.png" });
  await dialog.locator(".panel-tool-close").click();

  await page.locator(".tabs-title", { hasText: "Mapping Field" }).click();
  const rows = page.locator(
    ".datagrid:has(#mapping_grid) .datagrid-view2 .datagrid-body tr.datagrid-row"
  );
  const total = await rows.count();
  expect(total).toBeGreaterThan(200);
  await page.screenshot({ path: "tests/support/e2e/.output/mapping.png" });
  const search = page.locator(".toolbar:visible .textbox-text");
  await search.fill("medicationdispense whenhandedover");
  await search.press("Enter");
  await expect.poll(() => rows.count()).toBeLessThan(10);
  await expect(rows.first()).toContainText("MedicationDispense");
  const download = page.waitForEvent("download");
  await page.locator(".l-btn:visible", { hasText: "Unduh CSV" }).click();
  expect((await download).suggestedFilename()).toBe("mapping-satusehat.csv");
});

// Edge Case: area yang belum berisi harus menjelaskan langkah berikutnya, tidak kosong begitu saja.
test("harus menampilkan keterangan di tengah saat belum ada data", async ({ page }) => {
  const shot = (name: string) =>
    page.screenshot({ path: `tests/support/e2e/.output/kosong-${name}.png` });
  const empty = page.locator(".empty-state:visible");
  await page.route("**/simulator/visit/datagrid*", (route) =>
    route.fulfill({ json: { total: 0, rows: [] } })
  );
  await page.route("**/simulator/history/datagrid*", (route) =>
    route.fulfill({ json: { total: 0, rows: [] } })
  );
  // Server test dipakai bersama, jadi Alkes bisa sudah diambil test lain.
  await page.route("**/simulator/staging/summary", (route) => route.fulfill({ json: {} }));
  await page.route("**/simulator/staging/datagrid?resource=device*", (route) =>
    route.fulfill({ json: { total: 0, rows: [] } })
  );
  await page.reload();
  await expect(empty.filter({ hasText: "Belum ada kunjungan dipilih" })).toBeVisible();
  await expect(empty.filter({ hasText: "Belum ada kunjungan hari ini" })).toBeVisible();
  // Di tengah panelnya, bukan menempel di atas.
  const title = (await page.locator("#form_empty strong").boundingBox())!;
  const panel = (await page.locator("#form_empty").boundingBox())!;
  const offset = title.y + title.height / 2 - (panel.y + panel.height / 2);
  expect(panel.height).toBeGreaterThan(400);
  expect(Math.abs(offset)).toBeLessThan(40);
  await shot("input");
  await page.locator("#main_tabs .tabs-title", { hasText: /^Request$/ }).click();
  await expect(empty.filter({ hasText: "Belum ada request" })).toBeVisible();
  await shot("request");

  await page.locator(".tabs-title", { hasText: "Riwayat" }).click();
  await expect(empty).toContainText("Belum ada riwayat");
  await shot("riwayat");

  await page.locator(".tabs-title", { hasText: "Data Staging" }).click();
  await page.locator("#staging_tabs .tabs-title", { hasText: "Alkes" }).click();
  await expect(empty).toContainText("Belum ada data Alkes");
  await shot("staging");
  await page.locator("#staging_tabs .tabs-title", { hasText: "Practitioner" }).click();
  await page.locator("#page_tabs .l-btn:visible", { hasText: "Get" }).click();
  await expect(empty).toHaveCount(0);
  const search = page.locator(".toolbar:visible .textbox-text");
  await search.fill("tidak-ada-nama-ini");
  await search.press("Enter");
  await expect(empty).toContainText("Practitioner tidak ditemukan");
  await shot("cari");

  await page.setViewportSize({ width: 390, height: 780 });
  await page.reload();
  await expect(empty.first()).toBeVisible();
  await expect(page.locator("#form_empty .empty-state")).toBeHidden();
  await page.waitForTimeout(500);
  await shot("ponsel");
});

// External Service: pengguna harus tahu ada data yang belum pasti, dan bahwa itu dicari dulu.
test("harus menyebut langkah yang jawabannya hilang sebelum mengirim lagi", async ({ page }) => {
  const [form] = sampleVisits();
  if (!form) throw new Error("Tidak ada kunjungan contoh.");
  const visit = { encounterId: "contoh", status: form.status, count: 2, pending: "Tekanan <b>x" };
  await page.route(`**/simulator/visit/${form.registrationNumber}/staging`, (route) =>
    route.fulfill({ json: { visit } })
  );
  await openVisit(page, form.registrationNumber);
  await expect(page.locator("#selected_visit")).toContainText(
    "2 data terkirim, 1 belum pasti (Tekanan <b>x)"
  );
  await page.locator("#btn_send").click();
  const dialog = page.locator(".messager-window");
  await expect(dialog).toContainText("Jawaban untuk Tekanan <b>x dulu tidak diterima");
  await page.screenshot({ path: "tests/support/e2e/.output/belum-pasti.png" });
  await dialog.locator(".l-btn", { hasText: "Batal" }).click();
});
