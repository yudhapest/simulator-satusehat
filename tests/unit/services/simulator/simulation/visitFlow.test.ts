/**
 * Unit: src/services/simulator/simulation/visitFlow.ts
 * Cakupan: urutan Encounter dan Condition rawat jalan, jam, dan langkah yang gagal.
 * Di luar cakupan: data klinis (clinicalFlow), IGD dan rawat inap (careFlows).
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createSatuSehatClient } from "@digitalmedika/satusehat";
import { createDryRunClient } from "../../../../../src/services/simulator/simulation/dryRunClient";
import { runVisitFlow } from "../../../../../src/services/simulator/simulation/visitFlow";
import { fullForms, identityOf } from "../../../../support/fixtures/fullForms";
import { sampleVisits } from "../../../../support/fixtures/sampleVisits";
import {
  clinicalForm,
  emergencyForm,
  inpatientForm,
  visitForm,
} from "../../../../support/fixtures/visitForms";

const identity = {
  organizationId: "ORG-UJI",
  registrationNumber: "2612010001",
  patient: { id: "P00000000001", name: "Pasien Contoh" },
  practitioner: { id: "10000000001", name: "Dokter Contoh" },
  location: { id: "11111111-1111-4111-8111-111111111111", name: "Poli Contoh" },
  moves: [],
  waitingLocation: { id: "55555555-5555-4555-8555-555555555555", name: "Ruang Tunggu" },
  doctors: [{ id: "10000000002", name: "Dokter Dua" }],
};

type EncounterBody = {
  status: string;
  period: { start: string; end?: string };
  statusHistory: { status: string; period: { start: string; end?: string } }[];
  diagnosis?: { condition: { reference: string }; rank: number }[];
};

describe("runVisitFlow", () => {
  // Happy Path: urutan status Encounter mengikuti panduan Kemenkes.
  it("harus mengirim datang, dilayani, diagnosis, lalu selesai", async () => {
    const { steps, failed } = await runVisitFlow(createDryRunClient(), identity, visitForm());

    assert.equal(failed, false);
    assert.deepEqual(
      steps.map((step) => `${step.method} ${step.resource}`),
      ["POST Encounter", "PUT Encounter", "POST Condition", "POST Composition", "PUT Encounter"]
    );
    const last = steps.at(-1)?.payload as EncounterBody;
    assert.equal(last.status, "finished");
    assert.deepEqual(
      last.statusHistory.map((entry) => entry.status),
      ["arrived", "in-progress", "finished"]
    );
    assert.equal(last.diagnosis?.[0]?.condition.reference, `Condition/${steps[2]?.resourceId}`);
  });

  // Regression: SATUSEHAT menolak `extension: []` (aturan 11100-11103) saat status pasien kosong.
  it("harus tidak mengirim array kosong di request mana pun", async () => {
    const findEmpty = (value: unknown, path: string): string[] => {
      if (Array.isArray(value) && value.length === 0) return [path];
      if (typeof value !== "object" || value === null) return [];
      return Object.entries(value).flatMap(([key, item]) => findEmpty(item, `${path}.${key}`));
    };
    const forms = [
      visitForm(),
      clinicalForm(),
      emergencyForm(),
      inpatientForm(),
      ...sampleVisits(),
      ...fullForms(),
    ];
    const empty: string[] = [];
    for (const form of forms) {
      const { steps } = await runVisitFlow(createDryRunClient(), identityOf(form), form);
      assert.ok(steps.length > 0);
      empty.push(...steps.flatMap((step) => findEmpty(step.payload, step.resource)));
    }
    assert.deepEqual([...new Set(empty)], []);
  });

  // Regression: jam SIMRS adalah WIB, bukan UTC.
  it("harus mengubah jam WIB menjadi waktu yang benar", async () => {
    const { steps } = await runVisitFlow(createDryRunClient(), identity, visitForm());
    const body = steps[0]?.payload as EncounterBody;
    assert.equal(new Date(body.period.start).toISOString(), "2026-12-01T01:00:00.000Z");
  });

  // Happy Path: diagnosis.rank 1 harus diagnosis primer.
  it("harus menaruh diagnosis primer di urutan pertama", async () => {
    const diagnoses = [
      { code: "R05", name: "Cough", primary: false },
      { code: "J06.9", name: "ISPA", primary: true },
    ];
    const { steps } = await runVisitFlow(createDryRunClient(), identity, visitForm({ diagnoses }));
    const [first] = steps.filter((step) => step.resource === "Condition");
    assert.match(JSON.stringify(first?.payload), /J06\.9/);
  });

  // Edge Case: pasien baru datang belum punya data klinis.
  it("harus berhenti setelah pendaftaran bila status baru datang", async () => {
    const form = visitForm({ status: "arrived", inProgressAt: "", finishedAt: "", diagnoses: [] });
    const { steps } = await runVisitFlow(createDryRunClient(), identity, form);
    assert.equal(steps.length, 1);
  });

  // Error Handling: alasan dari SATUSEHAT harus sampai ke petugas.
  it("harus berhenti di langkah yang ditolak dan menyimpan alasan SATUSEHAT", async () => {
    let calls = 0;
    const client = createSatuSehatClient({
      accessToken: "uji",
      fetch: async (_url, init) => {
        calls += 1;
        if (calls === 1) return Response.json({ ...JSON.parse(String(init?.body)), id: "enc-1" });
        return Response.json(
          { resourceType: "OperationOutcome", issue: [{ details: { text: "Aturan 10101" } }] },
          { status: 400 }
        );
      },
    });
    const { steps, failed } = await runVisitFlow(client, identity, visitForm());

    assert.equal(failed, true);
    assert.equal(steps.length, 2);
    assert.equal(steps[0]?.resourceId, "enc-1");
    assert.equal(steps[1]?.ok, false);
    assert.match(steps[1]?.message ?? "", /Aturan 10101/);
  });

  // External Service: setelah koneksi putus tidak diketahui apakah datanya tersimpan.
  it("harus memberi tahu bila koneksi putus dan datanya mungkin sudah tersimpan", async () => {
    const client = createSatuSehatClient({
      accessToken: "uji",
      fetch: async () => {
        throw new TypeError("fetch failed");
      },
    });
    const { steps } = await runVisitFlow(client, identity, visitForm());
    assert.match(steps[0]?.message ?? "", /mungkin sudah tersimpan/);
  });
});
