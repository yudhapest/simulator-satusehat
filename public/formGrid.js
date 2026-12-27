/*
 * Tabel isian di form: klik baris untuk mengubah, dengan tombol Tambah dan Hapus.
 * Tambahan pada kolom:
 * - options: pilihan tetap, atau fungsi bila pilihannya berubah.
 * - lookup: { system, fill }; kode dipilih dari daftar. `system` boleh fungsi dari isi baris.
 *   `fill` mengubah pilihan menjadi isi kolom; bawaannya mengisi `code` dan `name`.
 * - numeric: hanya angka; "integer" untuk angka bulat, "signed" bila boleh negatif.
 * - dateTime: tanggal dan jam. date: tanggal saja. readOnly: hanya ditampilkan, tidak ikut dikirim.
 * `fixedRows`: barisnya tetap, jadi tanpa Tambah dan Hapus.
 */
window.App.formGrids = [];
window.App.createFormGrid = function (
  selector,
  { columns, newRow, fixedRows, tools = [], ...options }
) {
  const { escapeHtml, toChoices, fields } = window.App;
  const grid = $(selector);
  let editing;

  const editorOf = (field) => grid.datagrid("getEditor", { index: editing, field })?.target;

  /** Isian awal dan pilihan bisa diambil dari tabel lain, jadi baris yang masih diedit disimpan. */
  function commitAll() {
    for (const other of window.App.formGrids) other.rows();
  }

  function openLookup(lookup) {
    const index = editing;
    const row = Object.fromEntries(
      columns.map((column) => [column.field, editorOf(column.field)?.textbox("getValue")])
    );
    const system = typeof lookup.system === "function" ? lookup.system(row) : lookup.system;
    window.App.pickCode(system, (entry) => {
      if (editing !== index) return;
      const { code, name } = entry;
      const picked = lookup.fill?.(entry) ?? { code, name };
      for (const [key, value] of Object.entries(picked)) {
        editorOf(key)?.textbox("setValue", value);
      }
    });
  }

  function endEditing() {
    if (editing === undefined) return;
    grid.datagrid("endEdit", editing);
    editing = undefined;
  }

  function edit(index) {
    if (editing === index) return;
    commitAll();
    grid.datagrid("selectRow", index).datagrid("beginEdit", index);
    editing = index;
    for (const { field, options: choices } of columns) {
      if (typeof choices === "function") {
        const editor = editorOf(field);
        const value = editor.combobox("getValue");
        editor.combobox("loadData", toChoices(choices())).combobox("setValue", value);
      }
    }
  }

  function add(row) {
    endEditing();
    grid.datagrid("appendRow", row);
    return grid.datagrid("getRows").length - 1;
  }

  function addNew() {
    commitAll();
    edit(add(newRow()));
  }

  function remove() {
    const row = grid.datagrid("getSelected");
    if (!row) return;
    endEditing();
    grid.datagrid("deleteRow", grid.datagrid("getRowIndex", row));
  }

  /** Tanggal di tabel tidak bisa diketik, jadi butuh tombol untuk mengosongkannya. */
  const clearable = (plugin) => ({
    buttons: [
      ...$.fn[plugin].defaults.buttons,
      {
        text: "Kosongkan",
        handler: (target) => $(target)[plugin]("setValue", "")[plugin]("hidePanel"),
      },
    ],
  });

  const rows = () => {
    endEditing();
    return grid.datagrid("getRows");
  };

  function toColumn({
    options: choices,
    multiline,
    lookup,
    numeric,
    dateTime,
    date,
    readOnly,
    prompt,
    ...column
  }) {
    if (readOnly) return { ...column, formatter: escapeHtml };
    if (dateTime || date) {
      const type = date ? "datebox" : "datetimebox";
      const format = date ? fields.date : fields.dateTime;
      const editor = { type, options: { ...format, ...clearable(type) } };
      return { ...column, formatter: escapeHtml, editor };
    }
    if (choices) {
      const data = typeof choices === "function" ? [] : toChoices(choices);
      const texts = new Map(data.map(({ value, text }) => [value, text]));
      return {
        ...column,
        formatter: (value) => escapeHtml(texts.get(value ?? "") ?? value),
        editor: {
          type: "combobox",
          options: {
            editable: false,
            panelHeight: "auto",
            panelMaxHeight: 220,
            panelMinWidth: 150,
            formatter: ({ text }) => escapeHtml(text),
            data,
          },
        },
      };
    }
    if (numeric) {
      const editor = {
        type: "numberbox",
        options: fields.number({ integer: numeric === "integer", signed: numeric === "signed" }),
      };
      return { ...column, formatter: escapeHtml, editor };
    }
    const editorOptions = { prompt, ...(multiline && { multiline: true, height: 72 }) };
    if (lookup && (typeof lookup.system === "function" || window.App.canPickCode(lookup.system))) {
      editorOptions.icons = [{ iconCls: "icon-search", handler: () => openLookup(lookup) }];
    }
    return {
      ...column,
      formatter: escapeHtml,
      editor: { type: "textbox", options: editorOptions },
    };
  }

  grid.datagrid({
    singleSelect: true,
    rownumbers: true,
    fitColumns: true,
    nowrap: false,
    emptyMsg: window.App.createEmptyState(
      "table",
      "Belum ada data",
      "Tekan Tambah, lalu klik barisnya untuk mengisi."
    ),
    toolbar: [
      ...(fixedRows
        ? []
        : [
            { text: "Tambah", iconCls: "icon-add", handler: addNew },
            { text: "Hapus", iconCls: "icon-delete", handler: remove },
          ]),
      ...tools,
    ],
    onClickRow: edit,
    columns: [columns.map(toColumn)],
    ...options,
  });

  const formGrid = {
    grid,
    add,
    edit,
    remove,
    rows,
    load: (data) => {
      editing = undefined;
      const filled = fixedRows?.map((row) => {
        const saved = data.find((item) => item[fixedRows.key] === row[fixedRows.key]);
        return { ...row, ...saved };
      });
      grid.datagrid("loadData", filled ?? data);
    },
  };
  window.App.formGrids.push(formGrid);
  return formGrid;
};
