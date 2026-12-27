/**
 * Integrasi: src/services/simulator/simulation/simulationService.ts dan lostStep.ts dengan riwayat di
 * berkas SQLite sungguhan
 * Cakupan: pengiriman yang jawabannya hilang atau aplikasinya mati di tengah, dan kunjungan yang
 * disimpan versi lama.
 * Di luar cakupan: pengiriman yang lancar dan melanjutkan kunjungan (routes/simulator/visit).
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { setTimeout } from "node:timers/promises";
import type { VisitForm } from "../../../../../src/requests/simulator/visitRequest";
import { HistoryService } from "../../../../../src/services/simulator/history/historyService";
import type { SavedVisit } from "../../../../../src/services/simulator/shared/stagingVisit";
import { SimulationService } from "../../../../../src/services/simulator/simulation/simulationService";
import { createFakeStaging } from "../../../../support/fakes/fakeStaging";
import { fullForms } from "../../../../support/fixtures/fullForms";
import { visitForm } from "../../../../support/fixtures/visitForms";

type Options = NonNullable<Parameters<typeof createFakeStaging>[0]>;

/** Data yang seharusnya ada di staging setelah `visitForm()` terkirim lengkap. */
const VISIT = { Encounter: 1, Condition: 1, Composition: 1 };

const folder = mkdtempSync(path.join(tmpdir(), "simulator-kirim-"));
const opened: HistoryService[] = [];
let files = 0;
after(() => {
  for (const history of opened) history.close();
  rmSync(folder, { recursive: true });
});

function start(options: Options = {}, { inMemory = false } = {}) {
  const staging = createFakeStaging(options);
  const file = inMemory ? ":memory:" : path.join(folder, `${(files += 1)}.sqlite`);
  /** Menyalakan aplikasi, atau menyalakannya lagi: berkas riwayatnya sama, memorinya baru. */
  const launch = () => {
    const history = new HistoryService(file);
    opened.push(history);
    return { history, service: new SimulationService(history, staging.target) };
  };
  /** Banyaknya data di staging per resource. */
  const count = () => {
    const total: Record<string, number> = {};
    for (const { resourceType } of staging.stored.values()) {
      total[String(resourceType)] = (total[String(resourceType)] ?? 0) + 1;
    }
    return total;
  };
  const posts = () => staging.requests.filter((row) => row.method === "POST").length;
  return { ...staging, launch, count, posts };
}

/** Mengirim, lalu berhenti menunggu begitu request yang tidak dijawab sudah sampai di staging. */
async function sendUntilHung(app: ReturnType<typeof start>, form: VisitForm, post: number) {
  void app.launch().service.send(form);
  while (app.posts() < post) await setTimeout(5);
  await setTimeout(5);
}

const formOf = (visitType: VisitForm["visitType"]) => {
  const form = fullForms().find((row) => row.visitType === visitType && row.status === "finished");
  assert.ok(form);
  // Nama bawaannya memuat kata yang juga ada di isian lain, jadi akan ditolak.
  return { ...form, patientName: "Zzyzx", doctorName: "Qwxyz" };
};

describe("jawaban SATUSEHAT yang hilang", () => {
  for (const visitType of ["rajal", "igd", "ranap"] as const) {
    // Regression: Kirim ulang dulu membuat data yang sama dua kali, dan tidak bisa dihapus.
    it(`harus tidak membuat data ganda untuk jenis resource mana pun (${visitType})`, async () => {
      const form = formOf(visitType);
      const whole = start();
      assert.equal((await whole.launch().service.send(form)).status, "success");
      const expected = whole.count();

      // Satu langkah untuk setiap jenis resource; pencariannya berbeda-beda.
      const resources = whole.requests
        .filter((row) => row.method === "POST")
        .map((row) => row.path.split("/").at(-1));
      const picked = [...new Set(resources)].map((name) => resources.lastIndexOf(name) + 1);
      await Promise.all(
        picked.map(async (post) => {
          const app = start({ broken: { post, as: "lost" } }, { inMemory: true });
          const { service } = app.launch();
          const failed = await service.send(form);
          const label = failed.steps.at(-1)?.label;
          assert.match(failed.steps.at(-1)?.message ?? "", /memeriksanya dulu di staging/);
          const resumed = await service.send(form);
          assert.equal(resumed.status, "success", `${label}: ${resumed.message}`);
          assert.deepEqual(app.count(), expected, label);
          assert.equal(resumed.steps.filter((step) => step.state === "found").length, 1, label);
        })
      );
    });
  }

  // External Service: 503 berarti tidak tersimpan, jadi datanya tetap harus dikirim.
  it("harus mengirim lagi bila ternyata belum tersimpan", async () => {
    const app = start({ broken: { post: 1, as: "unavailable" } });
    const { service } = app.launch();
    assert.equal((await service.send(visitForm())).status, "error");
    const resumed = await service.send(visitForm());
    assert.equal(resumed.status, "success", resumed.message);
    assert.deepEqual(app.count(), VISIT);
    assert.deepEqual(
      resumed.problems.filter(({ level }) => level === "error"),
      []
    );
  });

  // External Service: tanpa kepastian, lebih baik berhenti daripada menulis data ganda.
  it("harus tidak mengirim selama belum bisa memeriksa", async () => {
    const options: Options = { broken: { post: 2, as: "lost" }, search: "offline" };
    const app = start(options);
    const { service } = app.launch();
    await service.send(visitForm());
    const before = app.count();
    const blocked = await service.send(visitForm());
    assert.match(blocked.message, /Tidak dikirim: belum bisa memeriksa apakah "Diagnosis/);
    assert.deepEqual(app.count(), before);
    delete options.search;
    assert.equal((await service.send(visitForm())).status, "success");
    assert.deepEqual(app.count(), VISIT);
  });

  for (const search of ["rejected", "truncated"] as const) {
    // Edge Case: sebagian resource tidak bisa dicari; pengguna harus tahu risikonya.
    it(`harus memberi tahu bila pencariannya tidak memastikan (${search})`, async () => {
      const app = start({ broken: { post: 2, as: "lost" }, search });
      const { service } = app.launch();
      await service.send(visitForm());
      const resumed = await service.send(visitForm());
      assert.equal(resumed.status, "success");
      assert.match(JSON.stringify(resumed.problems), /mungkin ada dua di staging/);
    });
  }
});

describe("aplikasi mati di tengah pengiriman", () => {
  // Regression: catatan dulu baru disimpan setelah semua langkah selesai, jadi semuanya terulang.
  it("harus melanjutkan tanpa data ganda setelah dinyalakan lagi", async () => {
    const form = visitForm();
    for (const post of [1, 2, 3]) {
      const app = start({ broken: { post, as: "hung" } });
      await sendUntilHung(app, form, post);

      const { service, history } = app.launch();
      const [row] = service.listStagingVisits();
      assert.equal(row?.registrationNumber, form.registrationNumber);
      assert.ok(row.pending);
      assert.equal(service.listExchanges(form.registrationNumber).length, post === 1 ? 0 : post);
      assert.match(history.list({ page: 1, rows: 1 }).rows[0]?.message ?? "", /Terputus/);
      assert.equal(service.getSavedForm(form.registrationNumber)?.complete, true);

      assert.equal((await service.send(form)).status, "success");
      assert.deepEqual(app.count(), VISIT, `POST ke-${post}`);
      assert.equal(service.getStagingVisit(form.registrationNumber)?.pending, null);
    }
  });

  // Security: catatan di tengah pengiriman juga hanya boleh memuat identitas uji.
  it("harus tidak menyimpan identitas asli", async () => {
    const form = visitForm();
    const app = start({ broken: { post: 2, as: "hung" } });
    await sendUntilHung(app, form, 2);
    const { history } = app.launch();
    const saved = JSON.stringify([
      history.getStagingVisit(form.registrationNumber),
      history.find(1),
    ]);
    for (const secret of [form.patientName, form.patientIhsNumber, form.doctorName]) {
      assert.equal(saved.includes(secret), false, `"${secret}" ikut tersimpan`);
    }
  });
});

describe("kunjungan yang disimpan versi lama", () => {
  // Regression: satu isian yang tidak cocok dulu membuat seluruh kunjungan tidak bisa dibuka (500).
  it("harus tetap terbuka dengan isian yang tidak cocok dikosongkan", async () => {
    const { service, history } = start().launch();
    const form = visitForm();
    await service.send(form);
    const saved = history.getStagingVisit(form.registrationNumber) as SavedVisit;
    const outdated = { ...saved.form, status: "sudah-tidak-ada", diagnoses: "bukan daftar" };
    history.saveStagingVisit(form.registrationNumber, {
      ...saved,
      form: outdated as unknown as VisitForm,
    });

    const restored = service.getSavedForm(form.registrationNumber);
    assert.equal(restored?.complete, false);
    assert.equal(restored.form.status, "finished");
    assert.deepEqual(restored.form.diagnoses, []);
    assert.equal(restored.form.arrivedAt, form.arrivedAt);
  });
});
