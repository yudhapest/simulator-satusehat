/**
 * Unit: skala nyeri, racikan, diet, operasi, dan resume medis di
 * src/services/simulator/simulation
 * Cakupan: skor dan kategorinya, takaran racikan, NutritionOrder, laporan operasi, dan bagian
 * resume.
 * Di luar cakupan: obat jadi dan alkes (clinicalFlow).
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { VisitForm } from "../../../../../src/requests/simulator/visitRequest";
import { inspectClinical } from "../../../../../src/services/simulator/simulation/clinicalRules";
import { createDryRunClient } from "../../../../../src/services/simulator/simulation/dryRunClient";
import { runVisitFlow } from "../../../../../src/services/simulator/simulation/visitFlow";
import {
  clinicalForm,
  emergencyForm,
  treatmentFields,
  visitForm,
} from "../../../../support/fixtures/visitForms";

const identity = {
  organizationId: "ORG-UJI",
  registrationNumber: "SIM-1",
  patient: { id: "P-UJI", name: "Pasien Uji" },
  practitioner: { id: "D-UJI", name: "Dokter Uji" },
  location: { id: "11111111-1111-4111-8111-111111111111", name: "Lokasi Uji" },
  moves: [],
  waitingLocation: { id: "55555555-5555-4555-8555-555555555555", name: "Ruang Tunggu" },
  doctors: [{ id: "10000000002", name: "Dokter Dua" }],
};
type Coded = { coding: { code: string }[] };
type Quantity = { value: number; code: string };
type Observation = {
  code: Coded;
  valueBoolean?: boolean;
  valueInteger?: number;
  valueQuantity?: Quantity;
  interpretation?: Coded[];
  hasMember?: { reference: string }[];
  component?: { code: Coded; valueQuantity?: Quantity }[];
};
type Medication = {
  contained: {
    code?: Coded;
    extension: { valueCodeableConcept: Coded }[];
    ingredient: {
      itemCodeableConcept: Coded;
      strength: { numerator: Quantity; denominator: Quantity };
    }[];
  }[];
  dosageInstruction: Record<string, unknown>[];
};
type Section = {
  title: string;
  entry?: { reference: string }[];
  text?: { div: string };
  section?: Section[];
};
type Composition = { type: Coded; section: Section[] };

const run = async (form: VisitForm) => {
  const { steps, failed } = await runVisitFlow(createDryRunClient(), identity, form);
  assert.equal(failed, false, JSON.stringify(steps.at(-1)));
  const find = (label: string) => {
    const step = steps.find((row) => row.label.startsWith(label));
    assert.ok(step, `Langkah "${label}" tidak ada`);
    return step;
  };
  return { steps, find, body: <Body>(label: string) => find(label).payload as Body };
};
const errors = (form: VisitForm) =>
  inspectClinical(form)
    .filter((problem) => problem.level === "error")
    .map((problem) => problem.field);
const code = (concept: Coded | undefined) => concept?.coding[0]?.code;
const strengths = ({ contained }: Medication) =>
  contained[0]!.ingredient.map(({ itemCodeableConcept, strength }) => [
    code(itemCodeableConcept),
    strength.numerator.value,
    strength.numerator.code,
    strength.denominator.value,
    strength.denominator.code,
  ]);

describe("nyeri dan risiko jatuh", () => {
  // Happy Path: kategori risiko mengikuti skor dan skalanya.
  it("harus menautkan skala ke nyeri dan memberi kategori risiko sesuai skor", async () => {
    const { find, body } = await run(clinicalForm(treatmentFields()));
    const pain = body<Observation>("Nyeri");
    assert.equal(pain.valueBoolean, true);
    const scale = find("Skala nyeri");
    assert.deepEqual(pain.hasMember, [{ reference: `Observation/${scale.resourceId}` }]);
    assert.equal((scale.payload as Observation).valueInteger, 4);
    assert.equal(code(body<Observation>("Risiko jatuh").interpretation?.[0]), "OI000028");
  });

  // Happy Path: total NIPS tidak diketik supaya tidak salah jumlah.
  it("harus menghitung sendiri total NIPS", async () => {
    const nips = {
      pain: "yes",
      painScale: "nips",
      nipsFace: "LA32299-2",
      nipsCry: "LA32302-4",
      nipsBreathing: "LA32284-4",
      nipsArms: "LA32286-9",
      nipsLegs: "LA32285-1",
      nipsArousal: "LA11864-8",
    } as const;
    const { body } = await run(visitForm(nips));
    const scale = body<Observation>("Skala nyeri NIPS");
    assert.equal(scale.component?.at(-1)?.valueQuantity?.value, 5);
    assert.equal(code(scale.interpretation?.[0]), "76948002");
    assert.deepEqual(errors(visitForm({ ...nips, nipsCry: "" })), ["painScale"]);
  });

  // Error Handling: setiap skala punya batas berbeda.
  it("harus menolak skor di luar skala", () => {
    const cases = [
      [{ pain: "yes", painScale: "nrs", painScore: "11" }, "painScore"],
      [{ pain: "yes", painScale: "wong-baker", painScore: "3" }, "painScore"],
      [{ fallScale: "morse", fallScore: "126" }, "fallScore"],
      [{ fallScale: "humpty-dumpty", fallScore: "6" }, "fallScore"],
      [{ fallScale: "edmonson", fallScore: "" }, "fallScore"],
    ] as const;
    for (const [fields, field] of cases) assert.deepEqual(errors(visitForm(fields)), [field]);
  });
});

describe("obat racikan", () => {
  // Happy Path: racikan d.t.d. ditakar per kapsul.
  it("harus menulis takaran d.t.d. per kapsul di resep dan produk yang dipakai saat diserahkan", async () => {
    const { body } = await run(clinicalForm(treatmentFields()));
    const request = body<Medication>("Resep racikan Puyer Uji");
    assert.equal(request.contained[0]?.code, undefined);
    assert.equal(code(request.contained[0]?.extension[0]?.valueCodeableConcept), "SD");
    assert.deepEqual(strengths(request), [["91000001", 150, "mg", 1, "POWD"]]);
    const dispense = body<Medication>("Penyerahan obat racikan Puyer Uji");
    assert.deepEqual(strengths(dispense), [["93000001", 3, "TAB", 10, "POWD"]]);
  });

  // Edge Case: racikan non d.t.d. ditakar untuk seluruh sediaan.
  it("harus membagi bahan non d.t.d. dengan jumlah sediaan jadi", async () => {
    const { body } = await run(
      visitForm(
        treatmentFields({
          compounds: [{ ...treatmentFields().compounds[0]!, type: "EP" }],
          compoundIngredients: [
            {
              compoundName: "Puyer Uji",
              code: "93000001",
              name: "Produk Uji",
              amount: "5",
              unit: "TAB",
            },
          ],
        })
      )
    );
    const expected = [["93000001", 5, "TAB", 10, "POWD"]];
    assert.deepEqual(strengths(body<Medication>("Resep racikan")), expected);
    assert.deepEqual(strengths(body<Medication>("Penyerahan obat racikan")), expected);
  });

  // Error Handling: racikan tidak bisa dikirim tanpa bahan dan produknya.
  it("harus menolak bahan tanpa racikan, racikan tanpa bahan, dan produk yang belum diisi", () => {
    const { compounds, compoundIngredients } = treatmentFields();
    const ingredient = compoundIngredients[0]!;
    const check = (fields: Parameters<typeof visitForm>[0]) =>
      errors(visitForm({ compounds, compoundIngredients, ...fields }));
    assert.deepEqual(check({}), []);
    assert.deepEqual(check({ compounds: [] }), ["compoundIngredients"]);
    assert.deepEqual(check({ compoundIngredients: [] }), ["compounds"]);
    assert.deepEqual(check({ compoundIngredients: [{ ...ingredient, productCode: "" }] }), [
      "compoundIngredients",
    ]);
  });
});

describe("aturan pakai berupa teks", () => {
  // Edge Case: aturan pakai bila perlu tidak punya jadwal.
  it("harus dikirim tanpa dosis dan jadwal, tetapi menolak angka yang terisi sebagian", async () => {
    const [row] = clinicalForm().prescriptions;
    const asText = { ...row!, dose: "", frequency: "", days: "", instruction: "Bila perlu" };
    const { body } = await run(clinicalForm({ prescriptions: [asText] }));
    const [dosage] = body<Medication>("Resep").dosageInstruction;
    assert.equal(dosage?.patientInstruction, "Bila perlu");
    assert.equal(dosage?.timing, undefined);
    assert.equal(dosage?.doseAndRate, undefined);
    assert.deepEqual(errors(clinicalForm({ prescriptions: [asText] })), []);
    const without = (change: object) =>
      errors(clinicalForm({ prescriptions: [{ ...asText, instruction: "", ...change }] }));
    assert.deepEqual(without({}), []);
    assert.equal(without({ dose: "1" }).length, 2);
  });
});

describe("diet dan laporan operasi", () => {
  // Happy Path: semua isian diet menjadi satu permintaan.
  it("harus menyusun satu NutritionOrder dari jenis, zat gizi, dan pantangan", async () => {
    const { body } = await run(clinicalForm(treatmentFields()));
    const order = body<{
      intent: string;
      excludeFoodModifier: Coded[];
      oralDiet: { type: Coded[]; nutrient: { amount: Quantity }[]; instruction: string };
    }>("Rekomendasi diet");
    assert.equal(order.intent, "proposal");
    assert.equal(code(order.oralDiet.type[0]), "435731000124108");
    assert.equal(order.oralDiet.nutrient[0]?.amount.value, 60);
    assert.equal(code(order.excludeFoodModifier[0]), "1296980001");
  });

  // Security: teks bebas masuk ke div HTML di Composition.
  it("harus menulis narasi operasi sebagai teks, bukan HTML", async () => {
    const { body, steps } = await run(
      clinicalForm(treatmentFields({ surgeryFindings: "<b>5 cm</b> & lunak\nbersih" }))
    );
    const report = body<Composition>("Laporan operasi");
    const findings = report.section.find((row) => row.title === "Procedure Findings Section");
    assert.match(findings?.text?.div ?? "", /&lt;b&gt;5 cm&lt;\/b&gt; &amp; lunak<br\/>bersih/);
    assert.equal(findings?.entry?.length, 1);
    // Tindakan yang sama tidak dikirim dua kali.
    assert.equal(steps.filter((step) => step.label.includes("47.09")).length, 1);
  });

  // Edge Case: laporan operasi tetap wajib walau kodenya belum ada.
  it("harus tetap mengirim laporan tanpa Procedure bila kode ICD-9-CM kosong", async () => {
    const form = visitForm(treatmentFields({ surgeryCode: "" }));
    assert.deepEqual(errors(form), []);
    const { steps } = await run(form);
    assert.ok(steps.some((step) => step.label === "Laporan operasi"));
    assert.ok(!steps.some((step) => step.label.startsWith("Operasi")));
    const times = { surgeryStartedAt: "2026-12-01 08:50", surgeryEndedAt: "2026-12-01 08:40" };
    assert.deepEqual(errors(visitForm(treatmentFields(times))), ["surgeryStartedAt"]);
  });
});

describe("resume medis", () => {
  // Happy Path: resume hanya boleh merujuk data yang sudah terkirim.
  it("harus merangkum yang sudah terkirim menurut bagian, tepat sebelum kunjungan selesai", async () => {
    const { steps, find, body } = await run(
      emergencyForm(treatmentFields({ hospitalCourse: "Membaik" }))
    );
    assert.equal(steps.at(-2)?.label, "Resume medis");
    const resume = body<Composition>("Resume medis");
    assert.equal(code(resume.type), "97663-9");
    const flat = (rows: Section[]): Section[] =>
      rows.flatMap((row) => [row, ...flat(row.section ?? [])]);
    const entries = (title: string) =>
      flat(resume.section)
        .find((row) => row.title === title)
        ?.entry?.map(({ reference }) => reference);
    const reference = (label: string, resource: string) => `${resource}/${find(label).resourceId}`;

    assert.ok(entries("Asesmen Awal IGD")?.includes(reference("Risiko jatuh", "Observation")));
    assert.deepEqual(entries("Rekomendasi Diet"), [reference("Rekomendasi", "NutritionOrder")]);
    assert.ok(
      entries("Tindakan/Prosedur Medis")?.includes(reference("Laporan operasi", "Composition"))
    );
    assert.deepEqual(entries("Obat Pulang"), [
      reference("Resep racikan", "MedicationRequest"),
      reference("Penyerahan obat racikan", "MedicationDispense"),
    ]);
    // Semua rujukan sudah dibuat pada kunjungan ini, kecuali gambar buatan DICOM Router.
    const created = new Set(steps.map((step) => `${step.resource}/${step.resourceId}`));
    created.add("ImagingStudy/33333333-3333-4333-8333-333333333333");
    for (const row of flat(resume.section)) {
      for (const entry of row.entry ?? []) assert.ok(created.has(entry.reference));
    }
  });

  // Edge Case: resume medis adalah dokumen akhir kunjungan.
  it("harus tidak dibuat sebelum kunjungan selesai, dan bagian kosong tidak ditulis", async () => {
    const running = await run(clinicalForm({ status: "in-progress" }));
    assert.ok(!running.steps.some((step) => step.label === "Resume medis"));
    const { body } = await run(visitForm());
    assert.deepEqual(
      body<Composition>("Resume medis").section.map((row) => row.title),
      ["Diagnosis"]
    );
  });
});
