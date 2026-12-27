/**
 * Unit: src/services/simulator/simulation/assessmentFlow.ts dan assessmentRules.ts
 * Cakupan: layanan, dokter lain, skrining, tujuan perawatan, rasional klinis, risiko, tindakan
 * bertahap, dan obat kronis, menurut contoh request resmi.
 * Di luar cakupan: nyeri dan risiko jatuh (treatment).
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { VisitForm } from "../../../../../src/requests/simulator/visitRequest";
import {
  inspectClinical,
  inspectLeakedIdentity,
} from "../../../../../src/services/simulator/simulation/clinicalRules";
import { createDryRunClient } from "../../../../../src/services/simulator/simulation/dryRunClient";
import { runVisitFlow } from "../../../../../src/services/simulator/simulation/visitFlow";
import {
  inspectIdentity,
  inspectVisit,
} from "../../../../../src/services/simulator/simulation/visitRules";
import {
  assessmentFields,
  clinicalForm,
  emergencyForm,
  inpatientForm,
  screeningFields,
  visitForm,
} from "../../../../support/fixtures/visitForms";

const NOW = new Date("2026-12-26T12:00:00+07:00");
const WAITING = "55555555-5555-4555-8555-555555555555";
const identity = {
  organizationId: "ORG-UJI",
  registrationNumber: "SIM-1",
  patient: { id: "P-UJI", name: "Pasien Uji" },
  practitioner: { id: "D-UJI", name: "Dokter Uji" },
  location: { id: "11111111-1111-4111-8111-111111111111", name: "Lokasi Uji" },
  moves: [{ id: "22222222-2222-4222-8222-222222222222", name: "Lokasi Kedua" }],
  waitingLocation: { id: WAITING, name: "Ruang Tunggu" },
  doctors: [{ id: "D-DUA", name: "Dokter Dua" }],
};
type Reference = { reference: string };
type Concept = { coding: { code: string }[]; text?: string };
type Period = { start: string; end?: string };
type Encounter = {
  serviceType?: Concept;
  reasonCode?: Concept[];
  extension?: { url: string; valueCode?: string; valueReference?: Reference }[];
  participant: { individual: Reference; type: Concept[]; period: Period }[];
  location: { location: Reference; status: string }[];
  diagnosis: { condition: Reference }[];
  length?: { value: number; code: string };
};

const run = async (form: VisitForm) => {
  const { steps, failed } = await runVisitFlow(createDryRunClient(), identity, form);
  assert.equal(failed, false, JSON.stringify(steps.at(-1)));
  const find = (label: string) => {
    const step = steps.find((row) => row.label.startsWith(label));
    assert.ok(step, `Langkah "${label}" tidak ada`);
    return step;
  };
  return {
    steps,
    labels: steps.map((step) => step.label),
    body: <Body>(label: string) => find(label).payload as Body,
    reference: (label: string) => `${find(label).resource}/${find(label).resourceId}`,
    last: steps.at(-1)?.payload as Encounter,
  };
};
const messages = (form: VisitForm, level = "error") =>
  [...inspectVisit(form, NOW), ...inspectIdentity(form), ...inspectClinical(form)]
    .filter((problem) => problem.level === level)
    .map((problem) => problem.message);
const hasError = (form: VisitForm, pattern: RegExp) =>
  assert.ok(
    messages(form).some((message) => pattern.test(message)),
    `${pattern} tidak ada di: ${messages(form).join(" | ")}`
  );
const code = (concept: Concept | undefined) => concept?.coding[0]?.code;

describe("layanan dan dokter", () => {
  // Happy Path: ketiganya masuk ke Encounter sebagai extension.
  it("harus mengirim jenis layanan, status pasien, dan HealthcareService", async () => {
    const form = clinicalForm(assessmentFields());
    assert.deepEqual(messages(form), []);
    const { last } = await run(form);
    assert.equal(code(last.serviceType), "124");
    assert.deepEqual(
      last.extension?.map((row) => row.valueCode ?? row.valueReference?.reference),
      ["new", "returning", "new", "HealthcareService/66666666-6666-4666-8666-666666666666"]
    );
  });

  // Edge Case: hanya satu DPJP utama pada satu waktu.
  it("harus menutup DPJP lama saat diganti, tetapi tidak saat rawat bersama", async () => {
    const doctor = { at: "2026-12-01 09:00", doctorName: "Dokter Dua", practitionerId: "D-DUA" };
    const ends = async (type: "ATND" | "SPRF") => {
      const { last } = await run(inpatientForm({ doctors: [{ ...doctor, type }] }));
      return last.participant.map((row) => [code(row.type[0]), row.period.end]);
    };
    const finished = "2026-12-03T02:00:00.000Z";
    assert.deepEqual(await ends("ATND"), [
      ["ATND", "2026-12-01T02:00:00.000Z"],
      ["ATND", finished],
    ]);
    assert.deepEqual(await ends("SPRF"), [
      ["ATND", finished],
      ["SPRF", finished],
    ]);
  });

  // Happy Path: lama rawat ranap dihitung dalam hari.
  it("harus memindahkan pasien ranap dari tempat menunggu dan menghitung lama dalam hari", async () => {
    const { last, body } = await run(
      inpatientForm({ waitingLocationName: "IGD", waitingLocationId: WAITING, moves: [] })
    );
    assert.deepEqual(
      last.location.map((row) => row.location.reference),
      [`Location/${WAITING}`, `Location/${identity.location.id}`]
    );
    assert.equal(body<Encounter>("Menunggu kamar").location[0]?.status, "planned");
    assert.deepEqual([last.length?.value, last.length?.code], [2, "d"]);
  });

  // Edge Case: pasien meninggal saat tiba punya layanan sendiri.
  it("harus memakai layanan kematian untuk pasien yang meninggal saat tiba", async () => {
    const { body } = await run(emergencyForm({ triageLevel: "death-on-arrival" }));
    const first = body<Encounter>("Daftar kunjungan");
    assert.equal(code(first.serviceType), "85");
    assert.equal(code(first.reasonCode?.[0]), "63238001");
  });

  // Error Handling: jam di luar masa rawat ditolak SATUSEHAT.
  it("harus menolak dokter lain di luar jam rawat atau tanpa nomor IHS", () => {
    const doctors = [
      { at: "2026-12-04 09:00", type: "ATND" as const, doctorName: "Dua", practitionerId: "" },
    ];
    hasError(inpatientForm({ doctors }), /Dokter lain baris 1: jam setelah jam selesai/);
    hasError(inpatientForm({ doctors }), /Dokter lain baris 1: nomor IHS/);
  });

  // Regression: nama dokter kedua juga identitas asli, jadi tidak boleh ikut di isian bebas.
  it("harus menemukan nama dokter lain di isian bebas", () => {
    const doctors = [
      {
        at: "2026-12-01 09:00",
        type: "SPRF" as const,
        doctorName: "Dokter Konsulen",
        practitionerId: "10009",
      },
    ];
    assert.deepEqual(inspectLeakedIdentity(inpatientForm({ doctors })), []);
    const leaked = inpatientForm({ doctors, carePlan: "Konsul Dokter Konsulen" });
    assert.equal(inspectLeakedIdentity(leaked)[0]?.field, "doctors");
  });
});

describe("skrining IGD", () => {
  // Happy Path: jawaban rinci menentukan hasil skrining.
  it("harus mengirim kuesioner batuk dan gizi dengan rincian jawabannya", async () => {
    const form = emergencyForm(screeningFields());
    assert.deepEqual(messages(form), []);
    const { body, reference } = await run(form);
    type Item = { linkId: string; answer: Record<string, unknown>[]; item?: Item[] };
    const adult = body<{ questionnaire: string; item: Item[] }>("Skrining gizi dewasa");
    assert.match(adult.questionnaire, /Q0024$/);
    assert.deepEqual(adult.item.at(-1)?.answer, [
      { valueReference: { reference: reference("Hasil skrining gizi") } },
    ]);
    assert.match(JSON.stringify(adult.item[0]), /"value":4,"unit":"kg"/);
    const decubitus = body<{ hasMember: Reference[] }>("Risiko dekubitus");
    assert.equal(decubitus.hasMember[0]?.reference, reference("Skala Norton"));
  });

  // Error Handling: kuesioner setengah jadi menghasilkan skor yang salah.
  it("harus menolak kuesioner setengah jadi dan dua kelompok gizi", () => {
    const screeningAnswers = [
      { question: "cough.1", answer: "yes" as const },
      { question: "adult.1", answer: "no" as const },
      { question: "child.1", answer: "no" as const },
    ];
    const form = emergencyForm({ screeningAnswers });
    hasError(form, /Skrining batuk: pertanyaan 2, 3, 4, 5 belum dijawab/);
    hasError(form, /satu kelompok saja/);
    hasError(emergencyForm({ nortonScore: "4" }), /Norton harus angka 5 sampai 20/);
  });

  // Regression: daftar pertanyaan yang belum dijawab dulu dianggap data klinis.
  it("harus tidak menganggap pertanyaan kosong sebagai data klinis", () => {
    const empty = { visitType: "igd" as const, status: "arrived" as const, diagnoses: [] };
    const answers = (answer: "" | "yes") => [{ question: "cough.1", answer }];
    const warnings = (answer: "" | "yes") =>
      inspectClinical(visitForm({ ...empty, screeningAnswers: answers(answer) }))
        .map((row) => row.message)
        .filter((message) => message.includes("Status masih Datang"));
    assert.equal(warnings("").length, 0);
    assert.equal(warnings("yes").length, 1);
  });

  // Edge Case: skrining umum hanya ada di panduan IGD.
  it("harus tidak mengirim skrining IGD untuk rawat jalan", async () => {
    const { labels } = await run(clinicalForm(screeningFields()));
    assert.equal(labels.includes("Skrining batuk"), false);
  });
});

describe("rasional klinis, risiko, dan tujuan perawatan", () => {
  // Happy Path: rujukannya dua arah, jadi salah satunya diperbarui belakangan.
  it("harus saling merujuk antara rasional, diagnosis, dan risiko", async () => {
    const { body, reference, labels } = await run(clinicalForm(assessmentFields()));
    const diagnosis = body<{ stage: { assessment: Reference[] }[] }>("Diagnosis J06.9");
    assert.equal(diagnosis.stage[0]?.assessment[0]?.reference, reference("Rasional klinis"));
    const complete = body<{ problem: Reference[]; prognosisReference: Reference[] }>(
      "Rasional klinis dilengkapi"
    );
    assert.deepEqual(
      complete.problem.map((row) => row.reference),
      [reference("Diagnosis J06.9"), reference("Diagnosis J18.9")]
    );
    assert.equal(complete.prognosisReference[0]?.reference, reference("Penilaian risiko"));
    const risk = body<{ prediction: { probabilityDecimal: number }[] }>("Penilaian risiko");
    assert.equal(risk.prediction[0]?.probabilityDecimal, 0.25);
    assert.ok(labels.includes("Perkembangan tujuan perawatan"));
  });

  // Edge Case: Encounter hanya memuat diagnosis yang ditegakkan.
  it("harus menyimpan diagnosis banding sebagai Condition tanpa masuk Encounter", async () => {
    const { last, reference, body } = await run(clinicalForm(assessmentFields()));
    const listed = last.diagnosis.map((row) => row.condition.reference);
    assert.ok(listed.includes(reference("Diagnosis J06.9")));
    assert.equal(listed.includes(reference("Diagnosis J18.9")), false);
    const banding = body<{ verificationStatus: Concept }>("Diagnosis J18.9");
    assert.equal(code(banding.verificationStatus), "differential");
  });

  // Happy Path: kondisi yang hilang harus berstatus selesai.
  it("harus memperbarui kondisi harian yang sudah hilang", async () => {
    const row = { code: "386661006", name: "Fever", onsetAt: "2026-12-01 10:00" };
    const form = inpatientForm({ dailyConditions: [{ ...row, resolvedAt: "2026-12-02 08:00" }] });
    assert.deepEqual(messages(form), []);
    const { body } = await run(form);
    const resolved = body<{ clinicalStatus: Concept; abatementDateTime: string }>(
      "Kondisi harian 386661006 hilang"
    );
    assert.equal(code(resolved.clinicalStatus), "resolved");
    assert.equal(new Date(resolved.abatementDateTime).toISOString(), "2026-12-02T01:00:00.000Z");
  });

  // Error Handling: batas nilai mengikuti alat ukurnya.
  it("harus menolak isian yang salah", () => {
    const form = (overrides: Parameters<typeof assessmentFields>[0]) =>
      clinicalForm(assessmentFields(overrides));
    hasError(form({ riskProbability: "120" }), /0 sampai 100/);
    hasError(form({ riskOutcomeCode: "J18" }), /SNOMED CT/);
    hasError(form({ goalTargets: [{ code: "718-7", name: "Hb", dueDate: "besok" }] }), /tanggal/);
    const diagnoses = [
      { code: "J06.9", name: "ISPA", primary: true, certainty: "provisional" as const },
    ];
    hasError(form({ diagnoses }), /primer harus diagnosis yang sudah ditegakkan/);
  });
});

describe("tindakan dan laporannya", () => {
  // Happy Path: setiap langkah merujuk ID langkah sebelumnya.
  it("harus berurutan dari permintaan, tindakan, hasil, sampai laporan", async () => {
    const { labels, body, reference } = await run(clinicalForm(assessmentFields()));
    const start = labels.indexOf("Permintaan tindakan 89.52");
    assert.deepEqual(labels.slice(start, start + 4), [
      "Permintaan tindakan 89.52",
      "Tindakan 89.52",
      "Hasil EKG",
      "Laporan tindakan",
    ]);
    const procedure = body<{ basedOn: Reference[]; performedPeriod: Period }>("Tindakan 89.52");
    assert.equal(procedure.basedOn[0]?.reference, reference("Permintaan tindakan"));
    assert.equal(procedure.performedPeriod.end, "2026-12-01T01:50:00.000Z");
    const result = body<{ component: { valueBoolean: boolean }[]; partOf: Reference[] }>(
      "Hasil EKG"
    );
    // "Ya" yang diketik di tabel dibaca sebagai true.
    assert.equal(result.component[0]?.valueBoolean, true);
    assert.equal(result.partOf[0]?.reference, reference("Tindakan 89.52"));
  });

  // Error Handling: hasil tanpa tindakannya tidak punya rujukan.
  it("harus menolak hasil dan laporan yang tidak cocok dengan tindakannya", () => {
    const form = (overrides: Parameters<typeof assessmentFields>[0]) =>
      clinicalForm(assessmentFields(overrides));
    const result = { procedureCode: "89.52", component: "70822001" as const, value: "40" };
    hasError(form({ procedureResults: [result] }), /bukan Ekokardiografi/);
    hasError(form({ procedureResults: [{ ...result, procedureCode: "00.00" }] }), /tidak ada/);
    const vague = { procedureCode: "89.52", component: "426783006" as const, value: "mungkin" };
    hasError(form({ procedureResults: [vague] }), /Ya atau Tidak/);
    hasError(form({ procedureReportCode: "00.00" }), /tidak ada di daftar tindakan/);
  });
});

describe("obat kronis", () => {
  const chronic = (overrides = {}) => ({
    prescriptions: [
      {
        code: "93001019",
        name: "Obat Uji",
        dose: "1",
        unit: "TAB" as const,
        frequency: "1",
        days: "30",
        quantity: "30",
        route: "O" as const,
        firstDays: "7",
        lotNumber: "LOT-1",
        expirationDate: "2027-12-01",
        dispensed: true,
        ...overrides,
      },
    ],
  });

  // Happy Path: obat kronis dibagi menjadi dua penyerahan.
  it("harus menyerahkan obat dua kali dari satu resep", async () => {
    const form = clinicalForm(chronic());
    assert.deepEqual(messages(form), []);
    const { steps } = await run(form);
    const parts = steps
      .filter((step) => step.resource === "MedicationDispense")
      .map((step) => {
        const body = step.payload as {
          quantity: { value: number };
          daysSupply: { value: number };
          contained: { batch: { lotNumber: string } }[];
        };
        return [body.quantity.value, body.daysSupply.value, body.contained[0]?.batch.lotNumber];
      });
    assert.deepEqual(parts, [
      [7, 7, "LOT-1"],
      [23, 23, "LOT-1"],
    ]);
    assert.equal(steps.filter((step) => step.resource === "MedicationRequest").length, 1);
  });

  // Error Handling: jumlah obat tidak boleh menjadi pecahan.
  it("harus menolak pembagian yang tidak utuh", () => {
    hasError(clinicalForm(chronic({ quantity: "31" })), /tidak bisa dibagi rata/);
    hasError(clinicalForm(chronic({ firstDays: "30" })), /lebih kecil dari lama hari/);
  });
});
