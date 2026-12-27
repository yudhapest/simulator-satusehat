/* Alat bersama untuk semua halaman. */
window.App = (function () {
  // EasyUI merender isi sel, judul, dan pilihan sebagai HTML mentah, jadi semua teks di-escape di sini.
  const escapeHtml = (value) =>
    String(value ?? "").replace(
      /[&<>"']/g,
      (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]
    );
  function request(method, url, data) {
    return $.ajax({
      method,
      url,
      ...(data ? { contentType: "application/json", data: JSON.stringify(data) } : {}),
    });
  }

  /** Pilihan combobox dari objek { nilai: teks } atau daftar pasangan [nilai, teks]. */
  const toChoices = (options) =>
    (Array.isArray(options) ? options : Object.entries(options)).map(([value, text]) => ({
      value,
      text,
    }));

  const errorMessage = (xhr) =>
    xhr.responseJSON?.message ?? "Aplikasi tidak menjawab. Apakah masih berjalan?";

  let notice = null;
  /**
   * Pemberitahuan yang naik dari pojok kanan bawah, di atas baris tombol, lalu hilang sendiri. Yang
   * gagal tampil lebih lama. EasyUI menahannya selama kursor ada di atasnya.
   */
  function notify(kind, title, message) {
    if (notice?.data("dialog")) {
      // EasyUI error bila jendelanya dihapus di tengah animasi.
      notice.dialog("dialog").find("*").addBack().stop(true);
      notice.dialog("destroy");
    }
    const icon = kind === "error" ? "messager-error" : "messager-success";
    notice = $.messager.show({
      title: escapeHtml(title),
      msg:
        `<div class="notice" role="${kind === "error" ? "alert" : "status"}">` +
        `<div class="messager-icon ${icon}"></div><div>${escapeHtml(message)}</div></div>`,
      width: Math.min(360, window.innerWidth - 16),
      height: "auto",
      timeout: kind === "error" ? 10000 : 5000,
      showType: "slide",
      showSpeed: 400,
      style: { left: "", right: 8, top: "", bottom: 40 },
    });
  }
  const showError = (xhr) => notify("error", "Gagal", errorMessage(xhr));

  /** Panel EasyUI berisi JSON, dengan tombol salin di judulnya. */
  function createJsonPanel(title, value, { note = "", empty = "Tidak ada isi.", ...options } = {}) {
    const text = value === undefined || value === null ? "" : JSON.stringify(value, null, 2);
    const content = $("<div></div>");
    if (note) $('<div class="datagrid-toolbar json-url"></div>').text(note).appendTo(content);
    $('<pre class="json" tabindex="0"></pre>')
      .text(text || empty)
      .appendTo(content);
    const holder = $("<div></div>").append(content);
    content.panel({
      title: escapeHtml(title),
      tools: text ? [{ iconCls: "icon-copy", handler: () => copy(text) }] : [],
      ...options,
    });
    return holder.children();
  }

  /**
   * Keterangan di tengah area yang belum berisi: ikon abu-abu, judul, dan langkah berikutnya.
   * Berupa teks HTML supaya bisa dipakai sebagai emptyMsg datagrid. Ikonnya di public/icons/32.
   */
  const createEmptyState = (icon, title, hint = "") =>
    `<div class="empty-state"><img src="/public/icons/32/${escapeHtml(icon)}.png" alt="">` +
    `<strong>${escapeHtml(title)}</strong><span>${escapeHtml(hint)}</span></div>`;

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      notify("success", "Berhasil disalin", "JSON sudah ada di clipboard.");
    } catch {
      notify("error", "Gagal menyalin", "Browser menolak akses clipboard.");
    }
  }

  const isNarrow = () => window.innerWidth < 900;

  /**
   * Layar sempit tidak muat dua kolom: panel kiri dibuat selebar layar dan dilipat saat isinya
   * dipilih. Panel yang terlipat dibuka lagi lewat panah di tepi kiri.
   */
  function collapseWestWhenNarrow(selector, wideWidth) {
    const layout = $(selector);
    let narrow = null;
    const collapsed = () => layout.layout("panel", "west").panel("options").collapsed;
    const adapt = () => {
      const changed = narrow !== isNarrow();
      if (!changed && !narrow) return;
      narrow = isNarrow();
      if (changed && !narrow && collapsed()) layout.layout("expand", "west");
      const width = narrow ? window.innerWidth - 40 : wideWidth();
      layout.layout("panel", "west").panel("resize", { width });
      layout.layout("resize");
    };
    adapt();
    $(window).on("resize", adapt);
    return {
      hide: () => {
        if (narrow && !collapsed()) layout.layout("collapse", "west");
      },
    };
  }

  /** Menjalankan permintaan ke server sambil menampilkan penunggu; null bila gagal. */
  async function withProgress(text, run) {
    $.messager.progress({ title: "Mohon tunggu", text });
    try {
      return await run();
    } catch (xhr) {
      showError(xhr);
      return null;
    } finally {
      $.messager.progress("close");
    }
  }

  // Tombol EasyUI yang nonaktif tetap mengirim event klik.
  function onClick(selector, handler) {
    $(selector).on("click", function (event) {
      event.preventDefault();
      if (!$(this).linkbutton("options").disabled) handler();
    });
  }

  // Ukuran ringkas untuk semua komponen; warnanya tetap dari tema EasyUI.
  for (const plugin of [
    "textbox",
    "passwordbox",
    "combo",
    "combobox",
    "datebox",
    "datetimebox",
    "numberbox",
    "searchbox",
  ]) {
    $.fn[plugin].defaults.height = 22;
  }
  $.fn.datebox.defaults.panelWidth = 240;
  $.fn.datetimebox.defaults.panelWidth = 240;
  Object.assign($.fn.radiobutton.defaults, { width: 16, height: 16 });
  $.fn.tabs.defaults.tabHeight = 26;

  return {
    escapeHtml,
    request,
    toChoices,
    errorMessage,
    notify,
    showError,
    createJsonPanel,
    createEmptyState,
    collapseWestWhenNarrow,
    withProgress,
    onClick,
    /** Server SATUSEHAT yang dipilih di Pengaturan: "staging" atau "produksi". */
    serverName: () => $("body").data("satusehat-name"),
    canGet: () => $("body").data("satusehat-ready") === true,
    /** Selalu false untuk produksi. */
    canSend: () => $("body").data("can-send") === true,
    icdReady: () => $("body").data("icd-ready") === true,
  };
})();
