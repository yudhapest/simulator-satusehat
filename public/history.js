/* Tab Riwayat. */
$(function () {
  const { escapeHtml, createEmptyState, request, showError, visitResult } = window.App;
  const KIND_LABELS = { check: "Lihat Request", send: "Kirim ke Staging" };

  $("#history_grid").datagrid({
    url: "/simulator/history/datagrid",
    method: "get",
    fit: true,
    border: false,
    pagination: true,
    pageSize: 50,
    singleSelect: true,
    fitColumns: true,
    emptyMsg: createEmptyState(
      "clock_history_frame",
      "Belum ada riwayat",
      "Setiap Lihat Request dan Kirim ke Staging dicatat di sini."
    ),
    onLoadError: showError,
    onDblClickRow: async (_index, row) => {
      try {
        const detail = await request("GET", `/simulator/history/${row.id}`);
        const content = $("<div class='pane'></div>").appendTo("body");
        visitResult.render(content, detail, detail.kind);
        content.dialog({
          title: `${KIND_LABELS[detail.kind]} ${escapeHtml(detail.registrationNumber)}`,
          width: Math.min(1000, $(window).width() - 40),
          height: Math.min(640, $(window).height() - 40),
          modal: true,
          onClose: function () {
            $(this).dialog("destroy");
          },
        });
      } catch (xhr) {
        showError(xhr);
      }
    },
    columns: [
      [
        { field: "createdAt", title: "Waktu", width: 130, formatter: escapeHtml },
        { field: "kind", title: "Jenis", width: 110, formatter: (kind) => KIND_LABELS[kind] },
        { field: "registrationNumber", title: "No. Registrasi", width: 100, formatter: escapeHtml },
        {
          field: "status",
          title: "Hasil",
          width: 80,
          align: "center",
          formatter: (value) => (value === "success" ? "Berhasil" : "Gagal"),
        },
        { field: "message", title: "Keterangan", width: 340, formatter: escapeHtml },
      ],
    ],
  });
});
