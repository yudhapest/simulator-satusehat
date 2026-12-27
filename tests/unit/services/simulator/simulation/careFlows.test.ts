/**
 * Unit: alur IGD dan rawat inap di src/services/simulator/simulation
 * Cakupan: tahap Encounter IGD dan ranap, persiapan lab dan radiologi, farmasi, dan rencana
 * pulang.
 * Di luar cakupan: rawat jalan (visitFlow), jam rinci (timeline).
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { VisitForm } from "../../../../../src/requests/simulator/visitRequest";
import { inspectClinical } from "../../../../../src/services/simulator/simulation/clinicalRules";
import { createDryRunClient } from "../../../../../src/services/simulator/simulation/dryRunClient";
import { runVisitFlow } from "../../../../../src/services/simulator/simulation/visitFlow";
import {
  inspectIdentity,
  inspectVisit,
} from "../../../../../src/services/simulator/simulation/visitRules";
import {
  clinicalForm,
  emergencyForm,
  inpatientForm,
} from "../../../../support/fixtures/visitForms";

const NOW = new Date("2026-12-26T12:00:00+07:00");
const identity = {
  organizationId: "ORG-UJI",
  registrationNumber: "SIM-1",
  patient: { id: "P-UJI", name: "Pasien Uji" },
  practitioner: { id: "D-UJI", name: "Dokter Uji" },
  location: { id: "11111111-1111-4111-8111-111111111111", name: "Lokasi Uji" },
  moves: [{ id: "22222222-2222-4222-8222-222222222222", name: "Lokasi Kedua" }],
  waitingLocation: { id: "55555555-5555-4555-8555-555555555555", name: "Ruang Tunggu" },
  doctors: [{ id: "10000000002", name: "Dokter Dua" }],
};
type Coded = { coding: { code: string; display?: string }[]; text?: string };
type Reference = { reference: string };
type Period = { start: string; end?: string };
type Encounter = {
  status: string;
  class: { code: string };
  period: Period;
  length?: { value: number; code: string };
  statusHistory: { status: string; period: Period }[];
  classHistory: { class: { code: string }; period: Period }[];
  location: { location: Reference; status: string; period: Period }[];
  diagnosis: { use: Coded }[];
  basedOn?: Reference[];
  hospitalization: { admitSource?: Coded; dischargeDisposition: Coded };
};

const run = async (form: VisitForm) => {
  const result = await runVisitFlow(createDryRunClient(), identity, form);
  assert.equal(result.failed, false, JSON.stringify(result.steps.at(-1)));
  const find = (label: string) => {
    const step = result.steps.find((row) => row.label.startsWith(label));
    assert.ok(step, `Langkah "${label}" tidak ada`);
    return step;
  };
  return {
    steps: result.steps,
    find,
    /** Isi request langkah pertama yang labelnya diawali `label`. */
    body: <Body>(label: string) => find(label).payload as Body,
    encounter: result.steps.filter((row) => row.resource === "Encounter"),
  };
};
const messages = (form: VisitForm, level = "error") =>
  [...inspectVisit(form, NOW), ...inspectIdentity(form), ...inspectClinical(form)]
    .filter((problem) => problem.level === level)
    .map((problem) => problem.message);
const code = (concept: Coded | undefined) => concept?.coding[0]?.code;

describe("alur IGD", () => {
  // Happy Path: IGD punya triase dan bisa diobservasi.
  it("harus melewati arrived, triaged, in-progress, observasi, lalu finished", async () => {
    const { encounter } = await run(emergencyForm());
    assert.deepEqual(
      encounter.map((step) => step.label),
      ["Daftar kunjungan", "Triase", "Mulai dilayani", "Mulai observasi", "Kunjungan selesai"]
    );
    const last = encounter.at(-1)?.payload as Encounter;
    assert.deepEqual(
      last.statusHistory.map((row) => row.status),
      ["arrived", "triaged", "in-progress", "finished"]
    );
    assert.deepEqual(
      last.classHistory.map((row) => [row.class.code, Boolean(row.period.end)]),
      [
        ["EMER", true],
        ["OBSENC", true],
      ]
    );
    assert.equal(last.length?.value, 60);
    assert.equal(code(last.diagnosis[0]?.use), "AD");
    const { dischargeDisposition } = last.hospitalization;
    assert.equal(code(dischargeDisposition), "oth");
    assert.match(dischargeDisposition.text ?? "", /rawat inap/);
  });

  // Happy Path: dokumen triase merujuk data yang sudah terkirim.
  it("harus mengirim data triase dan merangkumnya di dokumen triase", async () => {
    const { steps, find, body } = await run(emergencyForm());
    const order = steps.map((step) => step.label);
    assert.ok(order.indexOf("Penilaian ABCDE") < order.indexOf("Mulai dilayani"));
    const document = body<{ section: { title: string; entry: Reference[] }[] }>("Dokumen triase");
    const entries = document.section.flatMap((section) => section.entry.map((e) => e.reference));
    for (const label of ["Sarana kedatangan", "Prosedur triase", "Keluhan utama", "Kesadaran"]) {
      const { resource, resourceId } = find(label);
      assert.ok(entries.includes(`${resource}/${resourceId}`), `${label} tidak dirangkum`);
    }
  });

  // Edge Case: triase terjadi di antara datang dan dilayani.
  it("harus meminta jam triase dan menolak urutan jam yang mundur", () => {
    assert.deepEqual(messages(emergencyForm()), []);
    assert.match(messages(emergencyForm({ triagedAt: "" }))[0] ?? "", /Jam triase belum diisi/);
    assert.match(messages(emergencyForm({ triagedAt: "2026-12-01 07:00" }))[0] ?? "", /lebih awal/);
    const late = emergencyForm({ observationAt: "2026-12-01 10:00" });
    assert.match(messages(late)[0] ?? "", /setelah jam selesai/);
  });

  // Edge Case: cara pulang dan tindak lanjut mudah bertentangan.
  it("harus mengingatkan cara pulang bila lanjut rawat inap", () => {
    const form = emergencyForm({ dischargeDisposition: "home" });
    assert.ok(messages(form, "warning").some((message) => message.includes("lanjut rawat inap")));
  });
});

describe("alur rawat inap", () => {
  // Happy Path: ranap dimulai dari menunggu kamar.
  it("harus planned, masuk kamar, pindah ruang, lalu finished", async () => {
    const { encounter } = await run(inpatientForm());
    assert.deepEqual(
      encounter.map((step) => step.label),
      ["Menunggu kamar", "Masuk rawat inap", "Pindah ruang", "Kunjungan selesai"]
    );
    const last = encounter.at(-1)?.payload as Encounter;
    assert.equal(last.class.code, "IMP");
    assert.equal(new Date(last.period.start).toISOString(), "2026-12-01T01:30:00.000Z");
    assert.deepEqual(
      last.location.map((row) => row.location.reference.split("/")[1]?.slice(0, 4)),
      ["1111", "2222"]
    );
    assert.equal(last.location[0]?.period.end, last.location[1]?.period.start);
    assert.match(last.basedOn?.[0]?.reference ?? "", /^ServiceRequest\/4444/);
    assert.equal(code(last.hospitalization.admitSource), "emd");
    assert.equal(code(last.diagnosis[0]?.use), "DD");
  });

  // Edge Case: pasien bisa langsung masuk kamar.
  it("harus langsung in-progress bila tidak menunggu kamar", async () => {
    const { encounter } = await run(inpatientForm({ arrivedAt: "" }));
    assert.equal((encounter[0]?.payload as Encounter).status, "in-progress");
    assert.equal(encounter.length, 3);
  });

  // Error Handling: Encounter ranap tidak lengkap tanpa kelas dan ruang.
  it("harus menolak kelas kosong, ruang tanpa ID, dan lama meninggal yang tidak cocok", () => {
    assert.deepEqual(messages(inpatientForm()), []);
    assert.match(messages(inpatientForm({ serviceClass: "" }))[0] ?? "", /Kelas perawatan/);
    const [move] = inpatientForm().moves;
    assert.ok(move);
    const moves = [{ ...move, locationId: "" }];
    assert.match(messages(inpatientForm({ moves }))[0] ?? "", /Pindah ruang baris 1/);
    const died = (dischargeDisposition: "exp-lt48h" | "exp-gt48h") =>
      messages(inpatientForm({ dischargeDisposition })).length;
    assert.deepEqual([died("exp-lt48h"), died("exp-gt48h")], [1, 0]);
  });
});

describe("laboratorium dan radiologi", () => {
  // Happy Path: hasil lab dibaca bersama status puasanya.
  it("harus menautkan puasa ke permintaan lab dan jam spesimen ke resource-nya", async () => {
    const [order] = clinicalForm().labOrders;
    const [result] = clinicalForm().labResults;
    assert.ok(order && result);
    const form = clinicalForm({
      fastingStartedAt: "2026-11-30 20:00",
      labOrders: [
        {
          ...order,
          fasting: "F",
          volume: "3",
          method: "82078001",
          site: "280388002",
          collectedAt: "2026-12-01 08:35",
          transportedAt: "2026-12-01 08:40",
          receivedAt: "2026-12-01 08:45",
        },
      ],
      labResults: [{ ...result, low: "12", high: "16" }],
    });
    assert.deepEqual(messages(form), []);
    const { find, body } = await run(form);
    const fasting = body<{ performedPeriod: Period }>("Puasa sebelum lab").performedPeriod;
    assert.equal(new Date(fasting.start).toISOString(), "2026-11-30T13:00:00.000Z");
    const request = body<{ supportingInfo: Reference[]; reasonCode: Coded[] }>("Permintaan lab");
    assert.equal(
      request.supportingInfo[0]?.reference,
      `Procedure/${find("Puasa sebelum lab").resourceId}`
    );
    assert.equal(code(request.reasonCode[0]), "J06.9");
    const specimen = body<{ collection: { quantity: { value: number } }; extension: object[] }>(
      "Spesimen"
    );
    assert.equal(specimen.collection.quantity.value, 3);
    assert.equal(specimen.extension.length, 2);
    const range = body<{ referenceRange: { low: { value: number } }[] }>("Hasil lab");
    assert.equal(range.referenceRange[0]?.low.value, 12);
    const report = body<{ basedOn: Reference[]; result: Reference[] }>("Laporan lab");
    assert.equal(report.result[0]?.reference, `Observation/${find("Hasil lab").resourceId}`);
  });

  // Happy Path: radiologi butuh status hamil dan alergi kontras.
  it("harus menautkan hamil, puasa, alergi kontras, dan gambar radiologi", async () => {
    const form = clinicalForm({
      pregnancy: "60001007",
      radiologyFasting: "F",
      radiologyFastingStartedAt: "2026-12-01 02:00",
      contrastAllergy: "inactive",
      contrastAllergyCode: "91000001",
      contrastAllergyName: "Kontras Contoh",
    });
    assert.deepEqual(messages(form), []);
    const { body } = await run(form);
    const request = body<{ supportingInfo: Reference[]; orderDetail: Coded[] }>(
      "Permintaan radiologi"
    );
    assert.deepEqual(
      request.supportingInfo.map((item) => item.reference.split("/")[0]),
      ["Observation", "Procedure", "AllergyIntolerance"]
    );
    assert.equal(request.orderDetail[1]?.coding[0]?.display, "ALATUJI");
    const report = body<{ imagingStudy: Reference[] }>("Laporan radiologi");
    assert.match(report.imagingStudy[0]?.reference ?? "", /^ImagingStudy\/3333/);
  });

  // Edge Case: pemeriksaan berisiko tidak boleh lewat tanpa catatan.
  it("harus mengingatkan sinar-X pada pasien hamil dan laporan tanpa gambar", () => {
    const [row] = clinicalForm().radiologies;
    assert.ok(row);
    const form = clinicalForm({
      pregnancy: "77386006",
      radiologies: [{ ...row, imagingStudyId: "" }],
    });
    const found = messages(form, "warning").join(" ");
    assert.match(found, /pasien hamil dan CR memakai sinar-X/);
    assert.match(found, /ID ImagingStudy kosong/);
  });
});

describe("farmasi", () => {
  // Happy Path: pengkajian dan pemberian obat merujuk resepnya.
  it("harus menautkan pengkajian dan pemberian obat ke resepnya", async () => {
    const { find, body } = await run(inpatientForm());
    const prescription = `MedicationRequest/${find("Resep").resourceId}`;
    const administration = body<{ request: Reference; category: Coded }>("Pemberian obat");
    assert.equal(administration.request.reference, prescription);
    assert.equal(code(administration.category), "inpatient");
    const review = body<{
      item: { answer?: { valueReference: Reference }[]; item?: { answer: object[] }[] }[];
    }>("Pengkajian resep");
    assert.equal(review.item[3]?.answer?.[0]?.valueReference.reference, prescription);
    assert.deepEqual(review.item[2]?.item?.[1]?.answer, [{ valueBoolean: true }]);
  });

  // Error Handling: pengkajian resep dijawab semua atau tidak sama sekali.
  it("harus menolak pengkajian setengah jadi dan pemberian obat di luar resep", () => {
    const half = clinicalForm({ prescriptionReview: [{ question: "1.1", answer: "yes" }] });
    assert.match(messages(half)[0] ?? "", /belum dijawab: 1\.2/);
    const [row] = inpatientForm().administrations;
    assert.ok(row);
    const wrong = inpatientForm({
      administrations: [{ ...row, prescriptionCode: "93999999", startedAt: "2026-12-05 08:00" }],
    });
    assert.equal(messages(wrong).length, 2);
  });
});

describe("rencana pulang", () => {
  // Happy Path: rencana pulang terdiri dari beberapa resource.
  it("harus mengirim rencana rawat, rencana pemulangan, dan rujukan dengan ambulans", async () => {
    const { steps, body } = await run(
      clinicalForm({
        carePlan: "Terapi simptomatik",
        medicalInstruction: "Pantau suhu",
        dischargeCriteria: "OV000072",
        dischargePlan: "Kontrol rutin",
        followUp: "referral-inpatient",
        ambulance: "yes",
      })
    );
    assert.equal(steps.filter((step) => step.resource === "CarePlan").length, 3);
    const referral = body<{ locationCode: Coded[] }>("Rujukan keluar");
    assert.deepEqual(referral.locationCode.map(code), ["HOSP", "AMB"]);
  });

  // Happy Path: kunjungan ranap merujuk surat perintah ini.
  it("harus membuat SPRI yang merujuk diagnosis", async () => {
    const { find, body } = await run(emergencyForm({ admissionOrder: "Observasi ketat" }));
    const order = body<{ code: Coded; reasonReference: Reference[] }>("Surat perintah rawat inap");
    assert.equal(
      order.reasonReference[0]?.reference,
      `Condition/${find("Diagnosis J06.9").resourceId}`
    );
  });
});
