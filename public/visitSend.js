/* Lihat Request, Kirim ke Staging, dan keterangan kunjungan di kiri bawah. */
$(function () {
  const { escapeHtml, notify, request, showError, onClick, fields, visitForm, visitResult } =
    window.App;
  const canSend = window.App.canSend();
  const RESULT_TAB = 1;
  /** Encounter kunjungan ini di staging, atau null bila belum pernah dikirim. */
  let staging = null;
  const NO_VISIT = "Belum ada kunjungan dipilih.";
  let visitTitle = "";

  function setBusy(busy) {
    $("#btn_check").linkbutton(busy || !visitForm.getSelected() ? "disable" : "enable");
    $("#btn_send").linkbutton(busy || !visitForm.getSelected() || !canSend ? "disable" : "enable");
    $("#btn_visit_delete").linkbutton(busy || !staging ? "disable" : "enable");
  }

  /** Keterangan di kiri bawah: sudah sampai mana kunjungan ini di staging. */
  function showStaging(visit) {
    staging = visit;
    const state = visit
      ? ` | Di staging: ${visitForm.STATUS_LABELS[visit.status]}, ${visit.count} data terkirim` +
        (visit.pending ? `, 1 belum pasti (${visit.pending})` : "")
      : "";
    $("#selected_visit")
      .text(visitTitle + state)
      .attr("title", visit?.encounterId ? `Encounter ${visit.encounterId}` : "");
    $("#btn_visit_delete").linkbutton(visit ? "enable" : "disable");
  }

  const getStagingUrl = () =>
    `/simulator/visit/${encodeURIComponent(visitForm.getRegistrationNumber())}/staging`;

  async function loadStaging() {
    const visit = visitForm.getSelected();
    if (!canSend || !visitForm.getRegistrationNumber()) return;
    try {
      const result = await request("GET", getStagingUrl());
      if (visit === visitForm.getSelected()) showStaging(result.visit);
    } catch (xhr) {
      if (visit === visitForm.getSelected()) showError(xhr);
    }
  }

  async function post(action, form, progressText) {
    setBusy(true);
    $.messager.progress({ title: "Mohon tunggu", text: progressText });
    try {
      const result = await request("POST", `/simulator/visit/${action}`, form);
      visitResult.showResult(result, action);
      $("#main_tabs").tabs("select", RESULT_TAB);
      return result;
    } catch (xhr) {
      showError(xhr);
      return null;
    } finally {
      $.messager.progress("close");
      setBusy(false);
      if ($("#history_grid").data("datagrid")) $("#history_grid").datagrid("reload");
    }
  }

  const confirm = (options) =>
    new Promise((resolve) => {
      $.messager.confirm({ width: 440, ...options, fn: (ok) => resolve(Boolean(ok)) });
    });

  /**
   * Selama Status masih Datang, hanya pendaftaran yang dikirim. Bila data klinis sudah diisi,
   * petugas ditawari menaikkan statusnya.
   */
  async function offerServed(form, problems) {
    if (form.status !== "arrived") return false;
    if (!problems.some(({ field: name, level }) => name === "status" && level === "warning")) {
      return false;
    }
    const now = fields.dateTime.formatter(new Date());
    const time = form.inProgressAt
      ? ""
      : `<br><br>Jam dilayani masih kosong dan akan diisi sekarang (${now}). Betulkan bila berbeda.`;
    const accepted = await confirm({
      title: "Status masih Datang",
      ok: "Ubah ke Dilayani",
      cancel: "Tetap Datang",
      msg:
        "Anamnesis dan data klinis lain baru dikirim setelah pasien <b>Dilayani</b>. " +
        `Dengan Status Datang, hanya pendaftaran yang dikirim.${time}`,
    });
    if (!accepted) return false;
    visitForm.setValue("status", "in-progress");
    if (!form.inProgressAt) visitForm.setValue("inProgressAt", now);
    return true;
  }

  const NOTICE_TITLES = {
    check: { success: "Data siap dikirim", error: "Data masih bermasalah" },
    send: { success: "Berhasil dikirim", error: "Gagal dikirim" },
  };
  function notifyResult(action, { registrationNumber }, { status, message, steps }) {
    const reason = steps.find((step) => !step.ok)?.message ?? "";
    const text = `${registrationNumber}: ${message} ${reason}`.trim();
    notify(status, NOTICE_TITLES[action][status], text);
  }

  /** Memeriksa form dan menampilkan request-nya. Tidak mengirim apa pun. */
  async function check() {
    const form = visitForm.read();
    const result = await post("check", form, "Memeriksa data...");
    // Nomor registrasi kunjungan baru bisa berubah setelah kunjungannya dibuka.
    await loadStaging();
    if (result && (await offerServed(form, result.problems))) return check();
    return { form, result };
  }

  onClick("#btn_check", async () => {
    const { form, result } = await check();
    if (result) notifyResult("check", form, result);
  });

  /** Kirim selalu memeriksa dulu, lalu meminta persetujuan untuk isi yang baru diperiksa itu. */
  onClick("#btn_send", async () => {
    const { form, result } = await check();
    if (!result) return;
    if (result.status !== "success") {
      const errors = result.problems.filter(({ level }) => level === "error");
      const list = errors.map(({ message }) => `<li>${escapeHtml(message)}</li>`).join("");
      $.messager.alert({
        title: "Belum bisa dikirim",
        msg: list ? `Betulkan dulu:<ul>${list}</ul>` : escapeHtml(result.message),
        icon: "warning",
        width: 440,
      });
      return;
    }
    const fresh = result.steps.filter((step) => !visitResult.isStored(step));
    if (fresh.length === 0) {
      $.messager.alert("Kirim ke Staging", "Semua data ini sudah ada di staging.", "info");
      return;
    }
    const target = staging?.encounterId
      ? "melanjutkan Encounter yang sudah ada"
      : "sebagai <b>Encounter baru</b>";
    const lost = staging?.pending
      ? `Jawaban untuk <b>${escapeHtml(staging.pending)}</b> dulu tidak diterima. Aplikasi mencarinya ` +
        "dulu di staging, dan tidak mengirimnya lagi bila sudah ada.<br><br>"
      : "";
    const accepted = await confirm({
      title: "Kirim ke Staging",
      ok: "Kirim",
      msg:
        `<b>${fresh.length} request</b> dikirim ke staging Kemenkes, ${target}. ` +
        `Data yang terkirim <b>tidak bisa dihapus</b>.<br><br>${lost}` +
        "Pasien, dokter, lokasi, dan nomor registrasi diganti data uji. Isian lain terkirim apa " +
        "adanya, jadi pastikan tidak ada nama atau data pasien di dalamnya.",
    });
    if (!accepted) return;
    const outcome = await post("send", form, "Mengirim ke staging...");
    if (outcome) notifyResult("send", form, outcome);
    loadStaging();
    window.App.visitList.reload();
  });

  /** Menampilkan keadaan kunjungan yang baru dibuka di form. */
  function openVisit(visit) {
    visitTitle = visit.registrationNumber;
    showStaging(null);
    loadStaging();
    visitResult.showNothing();
    setBusy(false);
  }

  function closeVisit() {
    visitTitle = NO_VISIT;
    showStaging(null);
    visitResult.showNothing();
    setBusy(false);
  }

  window.App.visitSend = {
    confirm,
    openVisit,
    closeVisit,
    getStaging: () => staging,
    getStagingUrl,
  };
});
