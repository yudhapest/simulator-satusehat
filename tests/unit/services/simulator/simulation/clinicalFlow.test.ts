/**
 * Unit: src/services/simulator/simulation/clinicalFlow.ts dan clinicalRules.ts
 * Cakupan: susunan resource anamnesis sampai pulang, aturan isinya, dan identitas di isian
 * bebas.
 * Di luar cakupan: IGD dan rawat inap (careFlows), jam (timeline).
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
import { clinicalForm, visitForm } from "../../../../support/fixtures/visitForms";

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
const run = async (form: VisitForm) => {
  const result = await runVisitFlow(createDryRunClient(), identity, form);
  assert.equal(result.failed, false, JSON.stringify(result.steps.at(-1)?.message));
  return result.steps;
};
const errors = (form: VisitForm) =>
  inspectClinical(form)
    .filter((problem) => problem.level === "error")
    .map((problem) => problem.message);
/** Mengganti sebagian isi baris pertama. */
const first = <Key extends "prescriptions" | "labResults" | "complaints" | "allergies" | "devices">(
  key: Key,
  change: Partial<VisitForm[Key][number]>
) => clinicalForm({ [key]: [{ ...clinicalForm()[key][0], ...change }] });

describe("runVisitFlow dengan data klinis", () => {
  // Happy Path: urutannya mengikuti panduan Kemenkes.
  it("harus mengirim setiap resource menurut urutan panduan", async () => {
    const steps = await run(clinicalForm());
    assert.deepEqual(
      steps.map((step) => step.resource),
      [
        ["Encounter", "Encounter"],
        ["Condition", "Condition", "Condition", "FamilyMemberHistory"],
        ["AllergyIntolerance", "MedicationStatement"],
        Array.from({ length: 6 }, () => "Observation"),
        ["Procedure", "ServiceRequest", "Specimen", "Observation", "DiagnosticReport"],
        ["ServiceRequest", "Observation", "DiagnosticReport"],
        ["ServiceRequest", "Procedure"],
        ["MedicationRequest", "QuestionnaireResponse", "Device", "DeviceRequest"],
        ["Condition"],
        ["MedicationDispense", "Procedure", "DeviceDispense", "DeviceUseStatement"],
        ["ClinicalImpression", "ServiceRequest", "Condition"],
        ["Composition", "Encounter"],
      ].flat()
    );
  });

  // Happy Path: Encounter dan penyerahan obat merujuk ID yang benar.
  it("harus menautkan keluhan utama (CC) dan resep dengan ID yang benar", async () => {
    const steps = await run(clinicalForm());
    const chief = steps.find((step) => step.label.startsWith("Keluhan utama"));
    const encounter = steps.at(-1)?.payload as {
      diagnosis: { condition: { reference: string }; use: { coding: { code: string }[] } }[];
    };
    assert.deepEqual(
      encounter.diagnosis.map((entry) => entry.use.coding[0]?.code),
      ["DD", "CC"]
    );
    assert.equal(encounter.diagnosis[1]?.condition.reference, `Condition/${chief?.resourceId}`);

    const request = steps.find((step) => step.resource === "MedicationRequest");
    const dispense = steps.find((step) => step.resource === "MedicationDispense")?.payload as {
      contained: unknown[];
      authorizingPrescription: { reference: string }[];
    };
    assert.equal(dispense.contained.length, 1);
    assert.equal(
      dispense.authorizingPrescription[0]?.reference,
      `MedicationRequest/${request?.resourceId}`
    );
  });

  // Happy Path: alkes punya empat resource yang saling merujuk.
  it("harus menautkan penyerahan alkes ke permintaan dan alatnya", async () => {
    const steps = await run(clinicalForm());
    const id = (resource: string) => steps.find((step) => step.resource === resource)?.resourceId;
    const dispense = steps.find((step) => step.resource === "DeviceDispense")?.payload as {
      basedOn: { reference: string }[];
      device: { reference: string };
    };
    assert.equal(dispense.basedOn[0]?.reference, `DeviceRequest/${id("DeviceRequest")}`);
    assert.equal(dispense.device.reference, `Device/${id("Device")}`);
  });

  // Edge Case: data pulang belum pasti selama masih dilayani.
  it("harus menunda data pulang selama masih dilayani", async () => {
    const steps = await run(clinicalForm({ status: "in-progress", finishedAt: "" }));
    const resources = steps.map((step) => step.resource);
    assert.ok(resources.includes("MedicationRequest"));
    assert.equal(resources.includes("MedicationDispense"), false);
    assert.equal(resources.includes("ClinicalImpression"), false);
  });

  // Edge Case: rawat inap butuh surat perintah dari kunjungan asal.
  it("harus membuat surat perintah rawat inap bila tindak lanjutnya rawat inap", async () => {
    const steps = await run(clinicalForm({ followUp: "737481003" }));
    assert.ok(steps.some((step) => step.label === "Surat perintah rawat inap"));
  });

  // Edge Case: hasil lab tidak selalu berupa angka.
  it("harus mengirim hasil lab berupa teks sebagai valueString", async () => {
    const steps = await run(first("labResults", { value: "Negatif", unit: "" }));
    const payload = steps.find((step) => step.label.startsWith("Hasil lab"))?.payload;
    assert.equal((payload as { valueString: string }).valueString, "Negatif");
  });
});

describe("inspectClinical", () => {
  // Happy Path: data klinis boleh kosong seluruhnya.
  it("harus menerima data lengkap dan data kosong", () => {
    assert.deepEqual(inspectClinical(clinicalForm()), []);
    assert.deepEqual(errors(visitForm()), []);
  });

  // Error Handling: kode dari sistem lain ditolak SATUSEHAT.
  it("harus menolak kode dari sistem yang salah", () => {
    assert.match(errors(first("complaints", { code: "R05" }))[0] ?? "", /SNOMED CT/);
    assert.match(errors(first("allergies", { category: "medication" }))[0] ?? "", /KFA/);
    assert.match(errors(first("labResults", { code: "718" }))[0] ?? "", /LOINC/);
  });

  // Edge Case: resep boleh memakai KFA 92, penyerahan harus 93.
  it("harus meminta KFA 93 hanya untuk obat yang diserahkan", () => {
    const code = "92001087";
    assert.match(errors(first("prescriptions", { code }))[0] ?? "", /diawali 93/);
    assert.deepEqual(errors(first("prescriptions", { code, dispensed: false })), []);
  });

  // Error Handling: nilai medis yang salah tidak boleh terkirim.
  it("harus menolak angka, hasil lab, dan tanggal yang salah", () => {
    assert.equal(errors(clinicalForm({ heartRate: "delapan" })).length, 1);
    assert.equal(errors(clinicalForm({ systolic: "80", diastolic: "120" })).length, 1);
    assert.equal(errors(clinicalForm({ diastolic: "" })).length, 1);
    assert.equal(errors(first("labResults", { unit: "" })).length, 1);
    assert.ok(errors(first("labResults", { orderCode: "1-8" })).length >= 1);
    assert.equal(errors(first("prescriptions", { frequency: "1.5" })).length, 1);
    assert.equal(errors(first("devices", { quantity: "0", code: "ALK-1" })).length, 2);
    assert.equal(errors(clinicalForm({ followUpDate: "2026-02-31" })).length, 1);
    assert.equal(errors(clinicalForm({ followUpDate: "2026-11-30" })).length, 1);
  });

  // Edge Case: isian yang belum akan dikirim harus disebutkan.
  it("harus memperingatkan bila keluhan utama kosong atau tahapnya belum sampai", () => {
    const fields = (form: VisitForm) => inspectClinical(form).map((problem) => problem.field);
    assert.deepEqual(fields(visitForm()), ["complaints"]);
    assert.deepEqual(fields(clinicalForm({ status: "arrived" })), ["status", "status"]);
  });
});

describe("inspectLeakedIdentity", () => {
  // Security: identitas pasien bisa tertulis di isian mana pun.
  it("harus menemukan identitas di isian mana pun, tetapi hanya kata utuh", () => {
    assert.deepEqual(inspectLeakedIdentity(clinicalForm()), []);
    const leaked = clinicalForm({ followUpInstruction: "Hubungi pasien-contoh, P00000000001" });
    assert.deepEqual(
      inspectLeakedIdentity(leaked).map((problem) => problem.field),
      ["patientName", "patientIhsNumber"]
    );
    const partOfWord = clinicalForm({ patientName: "Hem" });
    assert.deepEqual(inspectLeakedIdentity(partOfWord), []);

    // Catatan SIMRS sering menulis sebagian nama saja, atau menyalin NIK.
    const named = clinicalForm({ patientName: "Tuan Budiarto Rahasia", carePlan: "Tn. Budiarto" });
    const nik = clinicalForm({ carePlan: "NIK 0000000000000000" });
    for (const form of [named, nik]) assert.equal(inspectLeakedIdentity(form).length, 1);
  });
});
