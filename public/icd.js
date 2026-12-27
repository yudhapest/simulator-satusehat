/* Pemilih ICD-10 dari WHO, dipakai bagian Diagnosis. */
$(function () {
  const { escapeHtml, request, errorMessage, showError } = window.App;
  window.App.getIcd = (code) =>
    request("GET", `/simulator/icd/code/${encodeURIComponent(code.trim())}`);

  /** Membuka daftar ICD-10; `onPick` dipanggil dengan `{ code, name }`. */
  window.App.pickIcd = (onPick) => {
    if (!window.App.icdReady()) {
      $.messager.alert(
        "ICD-10 belum diatur",
        "Isi kunci WHO lewat tombol Pengaturan di kanan atas, tab WHO ICD.",
        "info"
      );
      return;
    }

    const dialog = $("<div></div>").appendTo("body");
    const toolbar = $('<div class="toolbar"></div>').appendTo("body");
    const code = $('<input style="width:200px">');
    const status = $("<span></span>").text("Ketik kode, atau buka bab di bawah.");
    toolbar.append($("<span></span>").append(code), status);
    const tree = $("<ul></ul>").appendTo($('<div class="pane"></div>').appendTo(dialog));

    const pick = (entry) => {
      if (!entry) {
        status.text("Pilih kode diagnosis, bukan bab atau blok.");
        return;
      }
      onPick(entry);
      dialog.dialog("close");
    };

    dialog.dialog({
      title: "Pilih ICD-10 (WHO, versi 2010)",
      iconCls: "icon-icd",
      width: Math.min(720, window.innerWidth - 24),
      height: Math.min(520, window.innerHeight - 24),
      modal: true,
      toolbar,
      buttons: [
        {
          text: "Pilih",
          iconCls: "icon-ok",
          handler: () => pick(tree.tree("getSelected")?.entry),
        },
        { text: "Batal", iconCls: "icon-clear", handler: () => dialog.dialog("close") },
      ],
      onClose: () => dialog.dialog("destroy"),
    });
    code.textbox({
      prompt: "Contoh: J06.9",
      buttonText: "Get",
      buttonIcon: "icon-get",
      onClickButton: search,
    });
    code.textbox("textbox").on("keydown", (event) => {
      if (event.key === "Enter") search();
    });
    tree.tree({
      url: "/simulator/icd/tree",
      method: "get",
      lines: true,
      formatter: (node) => escapeHtml(node.text),
      onDblClick: (node) => (node.entry ? pick(node.entry) : tree.tree("toggle", node.target)),
      onLoadError: showError,
    });

    async function search() {
      const text = code.textbox("getText");
      if (!text.trim()) return;
      status.text("Mencari...");
      try {
        pick(await window.App.getIcd(text));
      } catch (xhr) {
        status.text(errorMessage(xhr));
      }
    }
  };
});
