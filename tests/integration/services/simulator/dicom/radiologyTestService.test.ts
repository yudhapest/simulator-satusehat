/**
 * Integrasi: src/services/simulator/dicom/radiologyTestService.ts
 * Cakupan: kirim gambar, cari ImagingStudy, dan hasil bacaan, terhadap DICOM Router dan staging
 * tiruan.
 * Di luar cakupan: DICOM Router sungguhan.
 */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import type { ImagingOrder } from "../../../../../src/requests/simulator/dicomRequest";
import type { SimulationResult } from "../../../../../src/requests/simulator/visitRequest";
import { RadiologyTestService } from "../../../../../src/services/simulator/dicom/radiologyTestService";
import { HistoryService } from "../../../../../src/services/simulator/history/historyService";
import { SimulationService } from "../../../../../src/services/simulator/simulation/simulationService";
import { startFakePacs } from "../../../../support/fakes/fakePacs";
import { createFakeStaging } from "../../../../support/fakes/fakeStaging";
import { clinicalForm } from "../../../../support/fixtures/visitForms";

const PORT = 11199;
const destination = { host: "127.0.0.1", port: PORT, calledAe: "ROUTER", callingAe: "SIMULATOR" };
const STUDY_ID = "77777777-7777-4777-8777-777777777777";
const study = {
  resourceType: "ImagingStudy",
  id: STUDY_ID,
  status: "available",
  subject: { reference: "Patient/PASIEN-UJI" },
};

let pacs: Awaited<ReturnType<typeof startFakePacs>>;
before(async () => (pacs = await startFakePacs(PORT)));
after(() => pacs.close());

/** Riwayat berisi satu kunjungan radiologi yang sudah dikirim ke staging tiruan. */
async function setup(imagingStudy?: object) {
  const history = new HistoryService(":memory:");
  const { target, requests } = createFakeStaging(imagingStudy ? { imagingStudy } : {});
  const sent = await new SimulationService(history, target).send(clinicalForm());
  assert.equal(sent.status, "success", sent.message);
  requests.length = 0;
  const service = new RadiologyTestService(history, target, destination);
  const [order] = service.listOrders();
  assert.ok(order);
  return { service, requests, order, history };
}
const report = (order: ImagingOrder, result = "Tidak tampak kelainan") => ({
  accession: order.accession,
  result,
  conclusion: "",
});

describe("Uji PACS", () => {
  // Happy Path: gambar dicocokkan lewat accession number.
  it("harus mengirim gambar uji dengan accession number dan pasien uji", async () => {
    const { service, order } = await setup();
    assert.match((await service.echo()).message, /ROUTER menjawab/);
    await service.storeImage(order.accession);
    const image = pacs.images.at(-1);
    assert.equal(image?.AccessionNumber, order.accession);
    assert.equal(image?.PatientID, "PASIEN-UJI");
    assert.equal(image?.Modality, "CR");
    assert.equal(image?.Rows, 128);
  });

  // Happy Path: laporan harus merujuk gambar dan permintaannya.
  it("harus mengirim hasil bacaan yang merujuk ImagingStudy dan permintaannya", async () => {
    const { service, order, requests, history } = await setup(study);
    const result: SimulationResult = await service.sendReport(report(order));
    assert.equal(result.status, "success", result.message);
    const search = requests.find((request) => request.path.includes("/ImagingStudy"));
    assert.match(
      decodeURIComponent(search?.path ?? ""),
      new RegExp(`acsn/ORG-UJI\\|${order.accession}`)
    );
    const [observation, diagnostic] = result.steps;
    assert.match(JSON.stringify(observation?.payload), new RegExp(`ImagingStudy/${STUDY_ID}`));
    assert.match(
      JSON.stringify(diagnostic?.payload),
      /"imagingStudy".*"basedOn"|"basedOn".*"imagingStudy"/
    );
    assert.equal(history.list({ page: 1, rows: 10 }).total, 2);
  });

  // Edge Case: router butuh waktu sebelum ImagingStudy ada di staging.
  it("harus tidak mengirim hasil bacaan sebelum gambarnya ada", async () => {
    const { service, order, requests } = await setup();
    assert.equal((await service.findStudy(order.accession)).imagingStudyId, null);
    const result = await service.sendReport(report(order));
    assert.match(result.message, /ImagingStudy belum ada/);
    assert.equal(
      requests.some((request) => request.method === "POST"),
      false
    );
  });

  // Error Handling: hasil kosong tidak boleh terkirim.
  it("harus menolak hasil bacaan kosong dan accession yang tidak dikenal", async () => {
    const { service, order } = await setup(study);
    assert.equal((await service.sendReport(report(order, ""))).status, "error");
    await assert.rejects(service.findStudy("TIDAK-ADA"), /tidak ada di riwayat/);
  });

  // External Service: AE title salah dan router mati butuh tindakan berbeda.
  it("harus menjelaskan AE title yang ditolak dan router yang mati", async () => {
    const history = new HistoryService(":memory:");
    const service = (change: object) =>
      new RadiologyTestService(history, null, { ...destination, ...change });
    await assert.rejects(service({ callingAe: "LAIN" }).echo(), /menolak sambungan.*AE title/);
    await assert.rejects(service({ port: 1 }).echo(), /tidak bisa dihubungi/);
    await assert.rejects(service({ host: "" }).echo(), /Tujuan DICOM belum diisi/);
  });
});
