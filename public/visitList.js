/* Daftar Kunjungan: saringan tanggal, kunjungan baru, membuka, dan menghapus. */
$(function () {
  const {
    escapeHtml,
    createEmptyState,
    notify,
    request,
    showError,
    onClick,
    fields,
    visitForm,
    visitResult,
    visitSend,
  } = window.App;
  const listPanel = window.App.collapseWestWhenNarrow(
    "#visit_layout",
    () => window.innerWidth * 0.3
  );
  const TYPE_LABELS = Object.fromEntries(visitForm.TYPES);
  let latestVisitRequest = 0;

  /** Saringan memakai tanggal terakhir dikirim, seperti kolom di daftarnya. */
  const PERIODS = {
    today: { text: "Hari ini", empty: "hari ini", days: [0, 0] },
    yesterday: { text: "Kemarin", empty: "kemarin", days: [1, 1] },
    week: { text: "7 hari terakhir", empty: "7 hari terakhir", days: [6, 0] },
    date: { text: "Pilih tanggal", empty: "pada tanggal ini" },
    all: { text: "Semua tanggal" },
  };
  let period = "today";
  const daysAgo = (days) => {
    const now = new Date();
    return fields.formatDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - days));
  };

  /** Dihitung setiap daftar dimuat, supaya "Hari ini" tetap benar setelah lewat tengah malam. */
  function getVisitDates() {
    if (period === "all") return {};
    if (period === "date") {
      const date = $("#visit_date").datebox("getValue");
      return { from: date, to: date };
    }
    const [from, to] = PERIODS[period].days;
    return { from: daysAgo(from), to: daysAgo(to) };
  }

  const getEmptyVisits = () =>
    period === "all"
      ? createEmptyState(
          "hospital",
          "Belum ada kunjungan",
          "Kunjungan yang sudah dikirim ke staging tampil di sini."
        )
      : createEmptyState(
          "hospital",
          `Belum ada kunjungan ${PERIODS[period].empty}`,
          "Yang tampil adalah kunjungan yang dikirim ke staging pada tanggal itu. Pilih tanggal lain untuk melihat yang lama."
        );

  $("#visit_date").datebox({
    ...fields.date,
    width: 105,
    value: daysAgo(0),
    onChange: () => {
      if (period === "date") reloadVisits();
    },
  });
  $("#visit_period").combobox({
    data: Object.entries(PERIODS).map(([value, { text }]) => ({ value, text })),
    value: period,
    width: 120,
    editable: false,
    panelHeight: "auto",
    onChange: (value) => {
      period = value;
      $("#visit_date_box").toggle(period === "date");
      // Kotak tanggal bisa menambah baris di toolbar.
      $("#visit_grid").datagrid("resize");
      reloadVisits();
    },
  });

  $("#visit_grid").datagrid({
    url: "/simulator/visit/datagrid",
    method: "get",
    toolbar: "#visit_toolbar",
    fit: true,
    border: false,
    singleSelect: true,
    striped: true,
    fitColumns: true,
    onBeforeLoad: function (param) {
      Object.assign(param, getVisitDates());
      $(this).datagrid("options").emptyMsg = getEmptyVisits();
    },
    onLoadError: showError,
    onSelect: (_index, row) => openVisit(row.registrationNumber),
    columns: [
      [
        { field: "registrationNumber", title: "No. Registrasi", width: 110, formatter: escapeHtml },
        { field: "visitType", title: "Jenis", width: 75, formatter: (type) => TYPE_LABELS[type] },
        {
          field: "status",
          title: "Status",
          width: 60,
          formatter: (status) => visitForm.STATUS_LABELS[status],
        },
        { field: "count", title: "Data", width: 40, align: "right" },
        {
          field: "sentAt",
          title: "Terakhir dikirim",
          width: 115,
          formatter: (time) => escapeHtml(time.slice(0, 16)),
        },
      ],
    ],
  });

  function showVisit(visit) {
    visitForm.fill(visit);
    listPanel.hide();
    visitSend.openVisit(visit);
  }

  async function newVisit() {
    const current = ++latestVisitRequest;
    try {
      const { registrationNumber } = await request("GET", "/simulator/visit/nextNumber");
      if (current !== latestVisitRequest) return;
      $("#visit_grid").datagrid("clearSelections");
      $("#main_tabs").tabs("select", 0);
      showVisit({
        ...{ registrationNumber, visitType: "rajal", status: "arrived" },
        dischargeDisposition: "home",
      });
    } catch (xhr) {
      if (current === latestVisitRequest) showError(xhr);
    }
  }
  onClick("#btn_visit_new", newVisit);

  /** Kembali ke keadaan sebelum ada kunjungan yang dibuka. */
  function closeForm() {
    latestVisitRequest++;
    visitForm.close();
    visitSend.closeVisit();
    $("#main_tabs").tabs("select", 0);
  }

  onClick("#btn_visit_delete", async () => {
    const accepted = await visitSend.confirm({
      title: "Hapus Kunjungan",
      ok: "Hapus",
      msg:
        `Hapus <b>${escapeHtml(visitForm.getRegistrationNumber())}</b> dari daftar? Isi formnya tidak bisa ` +
        "dibuka lagi.<br><br>" +
        `${visitSend.getStaging().count} data yang sudah terkirim <b>tetap ada di staging</b>, dan catatannya ` +
        "tetap ada di tab Riwayat.",
    });
    if (!accepted) return;
    try {
      const number = visitForm.getRegistrationNumber();
      await request("DELETE", visitSend.getStagingUrl());
      notify("success", "Berhasil dihapus", `${number} sudah dihapus dari daftar.`);
      closeForm();
      reloadVisits();
    } catch (xhr) {
      showError(xhr);
    }
  });

  /** Memuat ulang daftar tanpa membuka ulang form yang sedang diisi. */
  const reloadVisits = () => $("#visit_grid").datagrid("clearSelections").datagrid("reload");

  async function openVisit(number) {
    // Klik cepat ke baris lain: jawaban lama tidak boleh menimpa pilihan terbaru.
    const current = ++latestVisitRequest;
    try {
      const { form, complete, steps } = await request(
        "GET",
        `/simulator/visit/${encodeURIComponent(number)}`
      );
      if (current !== latestVisitRequest) return;
      showVisit(form);
      visitResult.showExchanges(steps);
      $("#main_tabs").tabs("select", 0);
      if (!complete) {
        $.messager.alert(
          "Isi form tidak lengkap",
          "Kunjungan ini disimpan versi lama aplikasi, jadi sebagian isiannya kosong di sini. " +
            "Yang sudah ada di staging tetap ada; lihat di tab Riwayat.",
          "info"
        );
      }
    } catch (xhr) {
      if (current === latestVisitRequest) showError(xhr);
    }
  }

  window.App.visitList = { reload: reloadVisits };
});
