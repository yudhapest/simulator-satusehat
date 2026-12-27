/**
 * Integrasi: src/routes/simulator/visit.ts, history.ts, dan halaman utama
 * Cakupan: halaman, Lihat Request, Kirim, melanjutkan kunjungan, nomor registrasi, daftar, dan
 * riwayat.
 * Di luar cakupan: susunan tiap resource FHIR (unit), tampilan (e2e).
 */
import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import dayjs from "dayjs";
import { buildApp } from "../../../../src/app";
import type { HistoryDetail, HistoryRow } from "../../../../src/requests/simulator/historyRequest";
import type {
  SimulationResult,
  VisitForm,
  VisitRow,
} from "../../../../src/requests/simulator/visitRequest";
import type { StagingTarget } from "../../../../src/services/simulator/shared/satuSehatTarget";
import { createFakeStaging } from "../../../support/fakes/fakeStaging";
import { clinicalForm, visitForm } from "../../../support/fixtures/visitForms";

const apps: { close(): Promise<unknown> }[] = [];
async function startApp(staging: StagingTarget | null = null) {
  const app = await buildApp({ logger: false, staging });
  apps.push(app);
  return app;
}
after(() => Promise.all(apps.map((app) => app.close())));

describe("halaman", () => {
  // Happy Path: halaman harus terbuka dan menyebut server yang dipakai.
  it("GET / harus menampilkan halaman dan status staging", async () => {
    const res = await (await startApp()).inject("/");
    assert.equal(res.statusCode, 200);
    assert.match(res.body, /SATUSEHAT staging belum diatur/);
  });

  // Error Handling: petugas membaca nama isian, bukan nama field.
  it("harus menjawab 400 berlabel dan 404 dengan pesan yang jelas", async () => {
    const app = await startApp();
    const invalid = await app.inject({
      method: "POST",
      url: "/simulator/visit/check",
      payload: { ...visitForm(), registrationNumber: "" },
    });
    assert.equal(invalid.statusCode, 400);
    assert.match(invalid.json<{ message: string }>().message, /No\. Registrasi/);
    assert.equal((await app.inject("/simulator/visit/0000000000")).statusCode, 404);
    assert.deepEqual((await app.inject("/simulator/visit/datagrid")).json(), {
      total: 0,
      rows: [],
    });
  });

  // Security: situs lain tidak boleh membaca data pasien atau memicu pengiriman.
  it("harus menolak host asing dan POST dari halaman lain", async () => {
    const app = await startApp();
    const host = await app.inject({ url: "/", headers: { host: "jahat.example" } });
    assert.equal(host.statusCode, 403);
    const origin = await app.inject({
      method: "POST",
      url: "/simulator/visit/check",
      headers: { host: "127.0.0.1:3100", origin: "http://jahat.example" },
      payload: visitForm(),
    });
    assert.equal(origin.statusCode, 403);
  });
});

describe("POST /simulator/visit/check", () => {
  // Happy Path: Lihat Request tidak boleh mengirim apa pun.
  it("harus lolos untuk data contoh yang lengkap tanpa mengirim apa pun", async () => {
    const { target, requests } = createFakeStaging();
    const app = await startApp(target);
    const payload = visitForm();
    const res = await app.inject({ method: "POST", url: "/simulator/visit/check", payload });
    const result = res.json<SimulationResult>();
    assert.equal(result.status, "success", JSON.stringify(result.problems));
    assert.equal(result.steps.length, 5);
    assert.equal(requests.length, 0);
    const [first] = result.steps;
    assert.equal(first?.httpStatus, 201);
    assert.match(first?.url ?? "", /\/fhir-r4\/v1\/Encounter$/);
    assert.deepEqual(first?.response, { ...(first?.payload as object), id: first?.resourceId });
  });

  // Edge Case: ID yang kosong tidak boleh menyembunyikan masalah lain.
  it("harus melaporkan ID yang kosong tetapi tetap memeriksa bagian lain", async () => {
    const app = await startApp();
    const payload = visitForm({ patientIhsNumber: "" });
    const res = await app.inject({ method: "POST", url: "/simulator/visit/check", payload });
    const result = res.json<SimulationResult>();
    assert.equal(result.status, "error");
    assert.deepEqual(
      result.problems.filter((problem) => problem.level === "error").map(({ field }) => field),
      ["patientIhsNumber"]
    );
    assert.equal(result.steps.length, 5);
  });

  // Security: riwayat tidak menyimpan identitas pasien asli dari hasil Periksa.
  it("harus mencatat riwayat tanpa JSON pasien", async () => {
    const app = await startApp();
    await app.inject({ method: "POST", url: "/simulator/visit/check", payload: visitForm() });
    const list = (await app.inject("/simulator/history/datagrid")).json<{ rows: HistoryRow[] }>();
    const id = list.rows[0]?.id;
    const detail = await app.inject(`/simulator/history/${id}`);
    assert.equal(detail.json<HistoryDetail>().steps.length, 5);
    assert.doesNotMatch(detail.body, /Pasien Contoh|P00000000001/);
  });
});

describe("POST /simulator/visit/send", () => {
  const send = async (staging: StagingTarget | null, payload: VisitForm) =>
    (await startApp(staging)).inject({ method: "POST", url: "/simulator/visit/send", payload });

  // Security: identitas asli tidak boleh keluar dari komputer ini.
  it("harus mengganti semua identitas asli dengan identitas uji", async () => {
    const { target, requests } = createFakeStaging();
    const form = visitForm();
    const result = (await send(target, form)).json<SimulationResult>();
    assert.equal(result.status, "success", result.message);
    assert.deepEqual(
      requests.filter((r) => r.method !== "GET").map((r) => r.method),
      ["POST", "PUT", "POST", "POST", "PUT"]
    );
    const sent = JSON.stringify(requests);
    for (const secret of [
      form.registrationNumber,
      form.patientName,
      form.patientIhsNumber,
      form.doctorName,
      form.practitionerId,
      form.locationName,
      form.locationId,
    ]) {
      assert.equal(sent.includes(secret), false, `"${secret}" ikut terkirim`);
    }
    assert.match(sent, /PASIEN-UJI/);
  });

  // Security: identitas asli juga bisa ikut lewat resource klinis.
  it("harus mengirim data klinis lengkap tanpa identitas asli", async () => {
    const { target, requests } = createFakeStaging();
    const form = clinicalForm();
    const result = (await send(target, form)).json<SimulationResult>();
    assert.equal(result.status, "success", result.message);
    const sent = JSON.stringify(requests);
    assert.match(sent, /Tidak tampak infiltrat/);
    for (const secret of [form.registrationNumber, form.patientName, form.patientIhsNumber]) {
      assert.equal(sent.includes(secret), false, `"${secret}" ikut terkirim`);
    }
  });

  // Security: isian bebas terkirim apa adanya.
  it("harus menolak bila nama pasien tertulis di isian bebas", async () => {
    const { target, requests } = createFakeStaging();
    const form = clinicalForm({
      examFindings: [{ site: "dada", finding: "An. PASIEN  CONTOH, simetris" }],
    });
    const result = (await send(target, form)).json<SimulationResult>();
    assert.equal(result.status, "error");
    assert.match(JSON.stringify(result.problems), /Nama pasien tertulis di isian lain/);
    assert.equal(requests.length, 0);
  });

  // Regression: pasien uji dipakai berulang, dan SATUSEHAT menolak riwayat keluarga yang sama.
  it("harus melanjutkan bila riwayat keluarga sudah ada di staging", async () => {
    const { target } = createFakeStaging({ duplicateFamilyHistory: true });
    const result = (await send(target, clinicalForm())).json<SimulationResult>();
    assert.equal(result.status, "success", result.message);
    assert.match(result.message, /1 dilewati karena sudah ada/);
  });

  // Edge Case: yang dikirim identitas uji, jadi nomor IHS asli tidak dibutuhkan.
  it("harus tetap bisa mengirim walau pasien asli belum punya nomor IHS", async () => {
    const { target } = createFakeStaging();
    const result = (
      await send(target, visitForm({ patientIhsNumber: "" }))
    ).json<SimulationResult>();
    assert.equal(result.status, "success");
  });

  // Error Handling: data yang salah tidak bisa ditarik lagi dari staging.
  it("harus tidak mengirim apa pun bila data kunjungan salah", async () => {
    const { target, requests } = createFakeStaging();
    const result = (await send(target, visitForm({ finishedAt: "" }))).json<SimulationResult>();
    assert.equal(result.status, "error");
    assert.equal(requests.length, 0);
  });

  // External Service: yang sudah tersimpan di staging harus diketahui petugas.
  it("harus menyebutkan langkah yang sudah tersimpan bila berhenti di tengah", async () => {
    const { target } = createFakeStaging({ rejectConditions: true });
    const result = (await send(target, visitForm())).json<SimulationResult>();
    assert.equal(result.status, "error");
    assert.match(result.message, /langkah 3.*2 langkah sebelumnya/);
    assert.match(result.steps[2]?.message ?? "", /Kode ditolak/);
    assert.equal(result.steps[2]?.httpStatus, 400);
    assert.match(JSON.stringify(result.steps[2]?.response), /OperationOutcome/);
  });

  // External Service: koneksi putus sebelum ada yang terkirim.
  it("harus memberi tahu bila staging tidak bisa dihubungi", async () => {
    const { target } = createFakeStaging({ offline: true });
    const result = (await send(target, visitForm())).json<SimulationResult>();
    assert.match(result.message, /Tidak dikirim: SATUSEHAT tidak bisa dihubungi/);
  });

  // Error Handling: tanpa kredensial tidak ada tujuan kirim.
  it("harus menolak dengan 409 bila kredensial belum diisi", async () => {
    assert.equal((await send(null, visitForm())).statusCode, 409);
  });

  // Edge Case: klik ganda tidak boleh membuat dua Encounter.
  it("harus menolak pengiriman kedua selama yang pertama berjalan", async () => {
    const app = await startApp(createFakeStaging().target);
    const post = () =>
      app.inject({ method: "POST", url: "/simulator/visit/send", payload: visitForm() });
    const codes = (await Promise.all([post(), post()])).map((res) => res.statusCode);
    assert.deepEqual(codes.sort(), [200, 409]);
  });
});

const start = async () => {
  const { target, requests } = createFakeStaging();
  const app = await startApp(target);
  const post = async (action: "check" | "send", payload: VisitForm) =>
    (
      await app.inject({ method: "POST", url: `/simulator/visit/${action}`, payload })
    ).json<SimulationResult>();
  /** Yang ditulis ke staging sejak panggilan sebelumnya. */
  const written = () =>
    requests
      .splice(0)
      .filter((row) => row.method !== "GET")
      .map((row) => `${row.method} ${row.path.split("/v1/")[1]?.split("/")[0]}`);
  return { app, post, written, requests };
};

describe("melanjutkan kunjungan di staging", () => {
  const arrived = () => clinicalForm({ status: "arrived" });

  // Regression: setiap Kirim dulu membuat Encounter baru.
  it("harus memakai Encounter yang sama dan hanya mengirim yang baru", async () => {
    const { app, post, written } = await start();
    const first = await post("send", arrived());
    assert.deepEqual(written(), ["POST Encounter"]);
    const id = first.steps[0]?.resourceId;

    const served = clinicalForm({ status: "in-progress" });
    const preview = await post("check", served);
    assert.match(preview.message, /1 sudah terkirim/);
    assert.equal(preview.steps[0]?.state, "sent");
    // Yang belum terkirim menampilkan data form; yang sudah terkirim menampilkan isi aslinya.
    assert.equal(preview.steps[1]?.state, "new");
    assert.match(JSON.stringify(preview.steps[1]?.payload), new RegExp(served.registrationNumber));
    assert.match(JSON.stringify(preview.steps[0]?.payload), /"SIM-/);

    const second = await post("send", served);
    assert.equal(second.status, "success", second.message);
    const sent = written();
    assert.equal(sent.includes("POST Encounter"), false);
    assert.equal(sent[0], "PUT Encounter");
    const complaint = second.steps.find((step) => step.label.startsWith("Keluhan utama"));
    assert.match(JSON.stringify(complaint?.payload), new RegExp(`Encounter/${id}`));

    const done = await post("send", clinicalForm());
    assert.equal(done.status, "success", done.message);
    assert.equal(written().includes("POST AllergyIntolerance"), false);
    const { visit } = (
      await app.inject({ url: `/simulator/visit/${served.registrationNumber}/staging` })
    ).json<{ visit: { encounterId: string; status: string } }>();
    assert.deepEqual([visit.encounterId, visit.status], [id, "finished"]);

    const again = await post("send", clinicalForm());
    assert.match(again.message, /Tidak ada yang baru/);
    assert.deepEqual(written(), []);
  });

  // Edge Case: data yang dibetulkan harus menjadi PUT, bukan data ganda.
  it("harus memperbarui setiap data yang diubah, bukan membuatnya lagi", async () => {
    const { post, written } = await start();
    await post("send", clinicalForm());
    written();
    // Jam selesai dipakai banyak resource, jadi semuanya ikut diperbarui.
    const result = await post("send", clinicalForm({ finishedAt: "2026-12-01 09:30" }));
    assert.equal(result.status, "success", result.message);
    const sent = written();
    assert.ok(sent.length > 3);
    // DeviceDispense dijawab staging tanpa ID, jadi tidak bisa diperbarui.
    assert.deepEqual(
      sent.filter((row) => row.startsWith("POST") && row !== "POST DeviceDispense"),
      []
    );
    assert.equal(sent.filter((row) => row === "PUT Encounter").length, 1);
  });

  // Security: daftar dan form yang dibuka lagi hanya memuat identitas uji.
  it("harus mendaftar kunjungan yang terkirim dan membuka lagi isinya tanpa identitas asli", async () => {
    const { app, post } = await start();
    const form = clinicalForm({
      visitType: "ranap",
      finishedAt: "2026-12-03 09:00",
      serviceClass: "2",
      waitingLocationName: "Ruang Asli",
      waitingLocationId: "77777777-7777-4777-8777-777777777777",
      doctors: [
        {
          at: "2026-12-02 09:00",
          type: "ATND",
          doctorName: "Dokter Pengganti Asli",
          practitionerId: "10009999999",
        },
      ],
    });
    await post("check", form);
    assert.deepEqual((await app.inject("/simulator/visit/datagrid")).json(), {
      total: 0,
      rows: [],
    });
    const sent = await post("send", form);
    assert.equal(sent.status, "success", JSON.stringify([sent.message, sent.problems]));

    const list = (await app.inject("/simulator/visit/datagrid")).json<{ rows: VisitRow[] }>();
    const [row] = list.rows;
    assert.equal(row?.registrationNumber, form.registrationNumber);
    assert.deepEqual([row?.visitType, row?.status], ["ranap", "finished"]);
    assert.match(row?.sentAt ?? "", /^\d{4}-/);

    const res = await app.inject(`/simulator/visit/${form.registrationNumber}`);
    const saved = res.json<{ form: VisitForm; complete: boolean }>();
    assert.equal(saved.complete, true);
    assert.deepEqual(saved.form.prescriptions, form.prescriptions);
    assert.equal(saved.form.patientIhsNumber, "PASIEN-UJI");
    for (const secret of [
      ...[form.patientName, form.patientIhsNumber, form.doctorName, form.practitionerId],
      ...[form.locationName, form.locationId, form.waitingLocationName],
      ...[form.waitingLocationId, "Dokter Pengganti Asli", "10009999999"],
    ]) {
      assert.equal(res.body.includes(secret), false, `"${secret}" ikut tersimpan`);
    }
    // Dibuka lagi lalu dikirim tanpa perubahan: tidak ada yang baru.
    assert.match((await post("send", saved.form)).message, /Tidak ada yang baru/);
  });

  // Regression: response hilang setelah halaman dimuat ulang atau Lihat Request ditekan lagi.
  it("harus menampilkan lagi request dan response yang sudah terkirim", async () => {
    const { app, post } = await start();
    const form = visitForm({ status: "arrived" });
    const [created] = (await post("send", form)).steps;
    const served = { ...form, status: "in-progress" as const };

    const preview = await post("check", served);
    assert.equal(preview.steps[0]?.state, "sent");
    assert.deepEqual(preview.steps[0]?.payload, created?.payload);
    assert.deepEqual(preview.steps[0]?.response, created?.response);
    assert.match(preview.steps[0]?.sentAt ?? "", /^\d{4}-/);

    const next = await post("send", served);
    assert.deepEqual(next.steps[0]?.response, created?.response);
    const opened = (await app.inject(`/simulator/visit/${form.registrationNumber}`)).json<{
      steps: SimulationResult["steps"];
    }>();
    // Setiap request muncul sekali, walau kunjungannya dikirim dua kali.
    assert.deepEqual(
      opened.steps.map((step) => `${step.method} ${step.resource} ${step.httpStatus}`),
      ["POST Encounter 200", "PUT Encounter 200"]
    );
    assert.deepEqual(opened.steps[0]?.response, created?.response);
    // Membuka kunjungan tidak menampilkan identitas yang diketik di form.
    assert.doesNotMatch(JSON.stringify(opened), /Pasien Contoh|P00000000001/);
  });

  // Happy Path: daftar disaring menurut tanggal terakhir dikirim.
  it("harus menyaring daftar menurut tanggal dan menolak tanggal yang salah", async () => {
    const { app, post } = await start();
    assert.equal((await post("send", visitForm())).status, "success");
    const getTotal = async (query: string) =>
      (await app.inject(`/simulator/visit/datagrid?${query}`)).json<{ total: number }>().total;
    const today = dayjs().format("YYYY-MM-DD");
    const yesterday = dayjs().subtract(1, "day").format("YYYY-MM-DD");
    assert.equal(await getTotal(`from=${today}&to=${today}`), 1);
    assert.equal(await getTotal(`from=${yesterday}&to=${yesterday}`), 0);
    assert.equal(await getTotal(`from=${yesterday}&to=${today}`), 1);
    assert.equal(await getTotal(""), 1);
    const invalid = await app.inject("/simulator/visit/datagrid?from=27-12-2026");
    assert.equal(invalid.statusCode, 400);
    assert.match(invalid.json<{ message: string }>().message, /Dari tanggal/);
  });

  // Edge Case: menghapus dari daftar tidak menghapus riwayat, dan nomornya tidak dipakai ulang.
  it("harus menghapus kunjungan dari daftar tanpa menghapus riwayatnya", async () => {
    const { app, post } = await start();
    const { registrationNumber } = (await app.inject("/simulator/visit/nextNumber")).json<{
      registrationNumber: string;
    }>();
    await post("send", visitForm({ registrationNumber }));
    const url = `/simulator/visit/${registrationNumber}`;
    assert.equal((await app.inject({ method: "DELETE", url: `${url}/staging` })).statusCode, 200);
    assert.equal((await app.inject(url)).statusCode, 404);
    const list = (await app.inject("/simulator/visit/datagrid")).json<{ total: number }>();
    assert.equal(list.total, 0);
    const history = (await app.inject("/simulator/history/datagrid")).json<{ total: number }>();
    assert.equal(history.total, 1);
    const next = (await app.inject("/simulator/visit/nextNumber")).json<{
      registrationNumber: string;
    }>();
    assert.notEqual(next.registrationNumber, registrationNumber);
  });

  // External Service: langkah yang sudah tersimpan tidak boleh dikirim lagi.
  it("harus melanjutkan dari langkah yang gagal", async () => {
    const options = { rejectConditions: true };
    const { target, requests } = createFakeStaging(options);
    const app = await startApp(target);
    const send = async () =>
      (
        await app.inject({ method: "POST", url: "/simulator/visit/send", payload: visitForm() })
      ).json<SimulationResult>();
    assert.equal((await send()).status, "error");
    options.rejectConditions = false;
    requests.length = 0;
    assert.equal((await send()).status, "success");
    assert.deepEqual(
      requests.filter((row) => row.method !== "GET").map((row) => row.method),
      ["POST", "POST", "PUT"]
    );
  });

  // Edge Case: Encounter di staging hanya bisa maju dan datanya tidak bisa dihapus.
  it("harus menolak status mundur dan menyebut data yang dihapus dari form", async () => {
    const { app, post, written } = await start();
    await post("send", clinicalForm({ status: "in-progress" }));
    const back = await post("send", arrived());
    assert.match(JSON.stringify(back.problems), /tidak bisa mundur ke Datang/);
    const removed = await post("send", clinicalForm({ status: "in-progress", allergies: [] }));
    assert.match(JSON.stringify(removed.problems), /Alergi .* tetap ada di staging/);

    written();
    const { registrationNumber } = arrived();
    await app.inject({ method: "DELETE", url: `/simulator/visit/${registrationNumber}/staging` });
    assert.equal((await post("send", arrived())).status, "success");
    assert.deepEqual(written(), ["POST Encounter"]);
  });
});

describe("GET /simulator/visit/nextNumber", () => {
  const next = async (app: Awaited<ReturnType<typeof startApp>>) =>
    (await app.inject("/simulator/visit/nextNumber")).json<{ registrationNumber: string }>()
      .registrationNumber;

  // Happy Path: nomor hanya terpakai bila kunjungannya dikirim, jadi urutannya tidak bolong.
  it("harus naik satu setelah kunjungan dikirim, bukan setelah diperiksa", async () => {
    const { app, post } = await start();
    const first = await next(app);
    assert.match(first, /^P\d{6}0001$/);
    await post("check", visitForm({ registrationNumber: first }));
    assert.equal(await next(app), first);
    await post("send", visitForm({ registrationNumber: first }));
    assert.equal(await next(app), first.replace(/1$/, "2"));
  });

  // Regression: nomor yang dihapus dari daftar masih dipakai kunjungan lama di riwayat.
  it("harus tidak memakai ulang nomor yang catatannya dihapus", async () => {
    const { app, post } = await start();
    const first = await next(app);
    await post("send", visitForm({ registrationNumber: first }));
    await app.inject({ method: "DELETE", url: `/simulator/visit/${first}/staging` });
    assert.equal(await next(app), first.replace(/1$/, "2"));
  });
});
