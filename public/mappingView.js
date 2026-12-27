/* Menampilkan public/mapping.js: di bawah isian, lewat tombol Mapping di tabel, dan di tab Mapping Field. */
$(function () {
  const { escapeHtml, createEmptyState, mapping } = window.App;

  /** Satu baris per field: isian yang mengisi beberapa resource muncul beberapa kali. */
  function toRows({ paths, note }, place) {
    return paths.map((path) => {
      const [resource, ...field] = path.split(".");
      return { ...place, resource, path: field.join("."), note };
    });
  }

  /** Nama tab dan bagian diambil dari form, supaya tidak ditulis dua kali. */
  function getPlace(id) {
    const element = $(id);
    const panel = element.closest("#input_tabs > .tabs-panels > .panel > .panel-body");
    return {
      tab: panel.panel("options").title,
      section: element.closest("fieldset").children("legend").text(),
    };
  }

  const COLUMNS = [
    { field: "label", title: "Isian", width: 130 },
    { field: "resource", title: "Resource", width: 140 },
    { field: "path", title: "Field", width: 330 },
    { field: "note", title: "Kode dan keterangan", width: 260 },
  ].map((column) => ({ ...column, formatter: escapeHtml }));

  function openGridMapping(title, data) {
    const dialog = $("<div></div>").appendTo("body");
    const grid = $("<table></table>").appendTo(dialog);
    dialog.dialog({
      title: `Mapping ${escapeHtml(title)}`,
      iconCls: "icon-mapping",
      width: Math.min(900, window.innerWidth - 24),
      height: Math.min(520, window.innerHeight - 24),
      modal: true,
      onClose: () => dialog.dialog("destroy"),
    });
    grid.datagrid({
      ...{ data, fit: true, border: false, singleSelect: true, striped: true },
      ...{ fitColumns: true, nowrap: false, columns: [COLUMNS] },
    });
  }

  function createCsvUrl(rows) {
    const toCell = (value) => `"${String(value).replaceAll('"', '""')}"`;
    const header = ["Tab", "Bagian", "Isian", "Resource", "Field", "Kode dan keterangan"];
    const lines = rows.map((row) =>
      [row.tab, row.section, row.label, row.resource, row.path, row.note].map(toCell).join(",")
    );
    // BOM supaya Excel membaca huruf seperti m² dan ° dengan benar.
    const text = `\ufeff${[header.map(toCell).join(","), ...lines].join("\r\n")}`;
    return URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  }

  function createTab(rows) {
    const button = $("<a href='javascript:void(0)'>Unduh CSV</a>");
    const search = $('<input style="width:260px">');
    const status = $("<span></span>");
    const toolbar = $('<div class="toolbar"></div>')
      .append($("<span></span>").append(search), button, status)
      .appendTo("body");
    const grid = $("#mapping_grid");
    let shown = rows;
    const show = () => status.text(`${shown.length} field`);

    search.searchbox({
      prompt: "Cari isian, resource, atau field",
      searcher: (value) => {
        const words = value.toLowerCase().split(/\s+/).filter(Boolean);
        shown = rows.filter((row) => {
          const text = Object.values(row).join(" ").toLowerCase();
          return words.every((word) => text.includes(word));
        });
        grid.datagrid("loadData", shown);
        show();
      },
    });
    button.linkbutton({
      iconCls: "icon-get",
      onClick: () => {
        const url = createCsvUrl(shown);
        $("<a>").attr({ href: url, download: "mapping-satusehat.csv" })[0].click();
        URL.revokeObjectURL(url);
      },
    });
    grid.datagrid({
      ...{ data: rows, toolbar, fit: true, border: false, singleSelect: true, striped: true },
      ...{ rownumbers: true, fitColumns: true, nowrap: false },
      emptyMsg: createEmptyState(
        "magnifier",
        "Tidak ditemukan",
        "Coba nama isian, resource, atau field lain."
      ),
      columns: [
        [
          { field: "tab", title: "Tab", width: 90, formatter: escapeHtml },
          { field: "section", title: "Bagian", width: 150, formatter: escapeHtml },
          ...COLUMNS,
        ],
      ],
    });
    show();
  }

  /** Baris mapping per isian dan tabel. */
  const rows = new Map();

  window.App.openMapping = (name) => openGridMapping(rows.get(name)[0].section, rows.get(name));

  /** Dipanggil sekali setelah semua isian dan tabel dibuat. */
  window.App.showMapping = ({ fields, grids }) => {
    for (const [name, { label }] of Object.entries(fields)) {
      const target = mapping[name];
      const holder = $(`#f_${name}`);
      const place = getPlace(holder);
      rows.set(name, toRows(target, { ...place, label: label ?? place.section }));
      const lines = target.paths.map((path) => $("<div></div>").text(path));
      if (target.note) lines.push($('<div class="fhir-note"></div>').text(target.note));
      $('<div class="fhir"></div>').append(lines).appendTo(holder.parent());
    }
    for (const [name, { columns }] of Object.entries(grids)) {
      const holder = $(`#g_${name}`);
      const place = getPlace(holder);
      const mapped = columns.filter(({ field }) => mapping[name][field]);
      const list = mapped.flatMap(({ field, title }) =>
        toRows(mapping[name][field], { ...place, label: title ?? "Kode pertanyaan" })
      );
      rows.set(name, list);
      const panel = holder.datagrid("getPanel");
      for (const { field } of mapped) {
        const { paths, note } = mapping[name][field];
        panel
          .find(`.datagrid-header td[field=${field}]`)
          .attr("title", [...paths, ...(note ? [note] : [])].join("\n"));
      }
    }
    // Urutannya mengikuti form, bukan urutan di kode.
    const order = $("[id^=f_], [id^=g_]")
      .toArray()
      .map(({ id }) => id.slice(2))
      .filter((name) => rows.has(name));
    createTab([...new Set(order)].flatMap((name) => rows.get(name)));
  };
});
