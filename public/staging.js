/* Data yang sudah ada di SATUSEHAT: tab Data Staging dan pemilih di form. */
$(function () {
  const {
    escapeHtml,
    createJsonPanel,
    createEmptyState,
    request,
    notify,
    showError,
    serverName,
    canGet,
  } = window.App;
  const id = { field: "id", title: "ID", width: 290 };
  const GRIDS = {
    location: [
      id,
      { field: "name", title: "Nama", width: 280 },
      { field: "code", title: "Kode", width: 160 },
      { field: "type", title: "Jenis", width: 140 },
      { field: "status", title: "Status", width: 100 },
    ],
    practitioner: [
      { ...id, title: "No. IHS", width: 180 },
      { field: "name", title: "Nama", width: 320 },
      { field: "encounter_count", title: "Jumlah Encounter", width: 140, align: "right" },
    ],
    patient: [
      { ...id, title: "No. IHS", width: 180 },
      { field: "name", title: "Nama", width: 320 },
      { field: "encounter_count", title: "Jumlah Encounter", width: 140, align: "right" },
    ],
    medication: [
      { ...id, title: "Kode KFA", width: 90 },
      { field: "name", title: "Nama obat", width: 420 },
      { field: "form", title: "Bentuk", width: 130 },
      { field: "manufacturer", title: "Pabrik", width: 220 },
      { field: "template_code", title: "KFA umum", width: 90 },
      { field: "template_name", title: "Nama umum", width: 280 },
    ],
    device: [
      { ...id, title: "Kode KFA", width: 90 },
      { field: "name", title: "Nama alkes", width: 420 },
      { field: "manufacturer", title: "Pabrik", width: 220 },
      { field: "template_code", title: "KFA umum", width: 90 },
      { field: "template_name", title: "Nama umum", width: 280 },
    ],
    encounter: [
      id,
      { field: "registration_number", title: "No. Registrasi", width: 210 },
      { field: "status", title: "Status", width: 100 },
      { field: "started_at", title: "Mulai", width: 200 },
      { field: "finished_at", title: "Selesai", width: 200 },
      { field: "patient_id", title: "No. IHS Pasien", width: 130 },
      { field: "practitioner_id", title: "No. IHS Dokter", width: 130 },
      { field: "location_id", title: "ID Location", width: 290 },
    ],
  };

  const LABELS = {
    location: "Location",
    practitioner: "Practitioner",
    patient: "Pasien",
    medication: "Obat",
    device: "Alkes",
    encounter: "Encounter",
  };
  const states = {};
  /** Teks status yang sedang tampil, per jenis data. Satu jenis bisa tampil di tab dan di pemilih. */
  const statusElements = [];

  function getEmptyState(resource, search) {
    const label = LABELS[resource];
    if (!canGet()) {
      const hint = "Isi lewat tombol Pengaturan di kanan atas.";
      return createEmptyState("server_database", "SATUSEHAT belum diatur", hint);
    }
    if (!states[resource]?.pulledAt) {
      const hint = `Tekan Get untuk mengambil data dari ${serverName()}.`;
      return createEmptyState("server_database", `Belum ada data ${label}`, hint);
    }
    if (search) return createEmptyState("magnifier", `${label} tidak ditemukan`, "Coba kata lain.");
    const hint = `Get berhasil, tetapi ${serverName()} tidak mengembalikan data.`;
    return createEmptyState("server_database", `Tidak ada data ${label}`, hint);
  }

  /** Isinya mengikuti hasil Get dan kata pencarian, jadi ditulis ulang setelah keduanya berubah. */
  function showEmptyState(grid, resource) {
    const { search } = grid.datagrid("options").queryParams;
    const message = grid.datagrid("getPanel").find(".datagrid-empty");
    message.html(getEmptyState(resource, search));
  }

  function showState(resource) {
    const { count, pulledAt, notes } = states[resource] ?? {};
    let text = `Tekan Get untuk mengambil data dari ${serverName()}.`;
    if (!canGet()) {
      text = "SATUSEHAT belum diatur. Isi lewat tombol Pengaturan di kanan atas.";
    } else if (pulledAt) {
      text = [`${count} data, diambil ${pulledAt}.`, ...notes].join(" ");
    }
    for (const item of statusElements) {
      if (item.resource !== resource) continue;
      // Di pemilih, klik dua kali berarti memilih, jadi petunjuknya hanya di tab.
      item.element.text(pulledAt && item.hint ? `${text} ${item.hint}` : text);
      // Teks yang panjang mengubah tinggi toolbar.
      item.grid.datagrid("resize");
      showEmptyState(item.grid, resource);
    }
  }

  async function pull(resource) {
    $.messager.progress({ title: "Mohon tunggu", text: `Mengambil ${LABELS[resource]}...` });
    try {
      states[resource] = await request("POST", "/simulator/staging/pull", { resource });
      showState(resource);
      for (const { resource: shown, grid } of statusElements) {
        if (shown === resource) grid.datagrid("reload");
      }
      const { count } = states[resource];
      notify("success", "Get berhasil", `${count} data ${LABELS[resource]} dari ${serverName()}.`);
    } catch (xhr) {
      showError(xhr);
    } finally {
      $.messager.progress("close");
    }
  }

  function createGrid(grid, resource, { hint, ...options } = {}) {
    const button = $("<a href='javascript:void(0)'>Get</a>");
    const search = $('<input style="width:200px">');
    const status = $("<span></span>");
    const toolbar = $('<div class="toolbar"></div>')
      .append(button, $("<span></span>").append(search), status)
      .appendTo("body");
    button.linkbutton({
      iconCls: "icon-get",
      disabled: !canGet(),
      onClick: () => pull(resource),
    });
    search.searchbox({
      prompt: `Cari ${LABELS[resource]}`,
      searcher: (value) => grid.datagrid("load", { resource, search: value }),
    });
    grid.datagrid({
      url: "/simulator/staging/datagrid",
      method: "get",
      queryParams: { resource, search: "" },
      toolbar,
      fit: true,
      border: false,
      pagination: true,
      pageSize: 50,
      rownumbers: true,
      singleSelect: true,
      emptyMsg: getEmptyState(resource, ""),
      onLoadSuccess: () => showEmptyState(grid, resource),
      onLoadError: showError,
      columns: [GRIDS[resource].map((column) => ({ ...column, formatter: escapeHtml }))],
      ...options,
    });
    statusElements.push({ resource, grid, hint, element: status });
    showState(resource);
  }

  /** Jenis data yang detailnya ada di KFA. */
  const hasDetail = (resource) => resource === "medication" || resource === "device";

  async function showDetail(resource, row) {
    if (!row) return;
    $.messager.progress({ title: "Mohon tunggu", text: "Membaca detail dari KFA..." });
    let detail;
    try {
      detail = await request("GET", `/simulator/staging/product/${encodeURIComponent(row.id)}`);
    } catch (xhr) {
      showError(xhr);
      return;
    } finally {
      $.messager.progress("close");
    }
    const dialog = $("<div></div>").appendTo("body");
    const tabs = $("<div></div>").appendTo(dialog);
    const grid = $("<table></table>").appendTo($('<div title="Detail"></div>').appendTo(tabs));
    $('<div title="JSON KFA"></div>')
      .append($('<div class="pane"></div>').append(createJsonPanel("Jawaban KFA", detail.raw)))
      .appendTo(tabs);
    dialog.dialog({
      title: `Detail ${LABELS[resource]} ${escapeHtml(detail.code)}`,
      iconCls: `icon-${resource}`,
      width: Math.min(860, window.innerWidth - 24),
      height: Math.min(620, window.innerHeight - 24),
      modal: true,
      buttons: [{ text: "Tutup", iconCls: "icon-clear", handler: () => dialog.dialog("close") }],
      onClose: () => dialog.dialog("destroy"),
    });
    tabs.tabs({ fit: true, border: false });
    grid.propertygrid({
      data: detail.rows,
      fit: true,
      border: false,
      showGroup: true,
      showHeader: false,
      scrollbarSize: 0,
      nowrap: false,
      groupFormatter: (group) => escapeHtml(group),
      columns: [
        [
          { field: "name", width: 60, formatter: escapeHtml },
          {
            field: "value",
            width: 200,
            formatter: (value) => `<span class="multiline">${escapeHtml(value)}</span>`,
          },
        ],
      ],
    });
  }

  for (const resource of Object.keys(GRIDS)) {
    createGrid(
      $(`#staging_${resource}`),
      resource,
      hasDetail(resource)
        ? {
            hint: "Klik dua kali untuk detail.",
            onDblClickRow: (_index, row) => showDetail(resource, row),
          }
        : {}
    );
  }

  /** Membuka daftar dari staging; `onPick` dipanggil dengan baris yang dipilih. */
  window.App.pickStaging = (resource, onPick) => {
    const dialog = $("<div></div>").appendTo("body");
    const grid = $("<table></table>").appendTo(dialog);
    const pick = (row) => {
      if (!row) return;
      onPick(row);
      dialog.dialog("close");
    };
    dialog.dialog({
      title: `Pilih ${LABELS[resource]} dari ${serverName()}`,
      iconCls: `icon-${resource}`,
      width: Math.min(720, window.innerWidth - 24),
      height: Math.min(460, window.innerHeight - 24),
      modal: true,
      buttons: [
        ...(hasDetail(resource)
          ? [
              {
                text: "Detail",
                iconCls: "icon-preview",
                handler: () => showDetail(resource, grid.datagrid("getSelected")),
              },
            ]
          : []),
        { text: "Pilih", iconCls: "icon-ok", handler: () => pick(grid.datagrid("getSelected")) },
        { text: "Batal", iconCls: "icon-clear", handler: () => dialog.dialog("close") },
      ],
      onClose: () => {
        statusElements.splice(
          statusElements.findIndex((item) => item.grid === grid),
          1
        );
        dialog.dialog("destroy");
      },
    });
    createGrid(grid, resource, { onDblClickRow: (_index, row) => pick(row) });
    if (canGet() && !states[resource]?.pulledAt) pull(resource);
  };

  request("GET", "/simulator/staging/summary").then((summary) => {
    Object.assign(states, summary);
    Object.keys(summary).forEach(showState);
  }, showError);
});
