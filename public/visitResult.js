/* Tab Hasil: request dan response setiap langkah. */
$(function () {
  const { escapeHtml, createEmptyState, createJsonPanel } = window.App;
  const NO_RESULT = createEmptyState(
    "page_find",
    "Belum ada request",
    "Pilih kunjungan, lalu tekan Lihat Request (tidak mengirim) atau Kirim ke Staging."
  );

  /** Sudah ada di staging sebelum tombol ini ditekan. */
  const isStored = ({ state }) => state === "sent" || state === "found";

  function createExchange(step, kind) {
    const request = createJsonPanel("Request", step.payload, {
      note: step.url ? `${step.method} ${step.url}` : "",
    });
    // Jawaban tiruan Lihat Request tidak ditampilkan, supaya tidak dikira dari server.
    const isSimulated = kind === "check" && !isStored(step);
    const status = step.httpStatus ? `HTTP ${step.httpStatus}` : "";
    const response = createJsonPanel("Response", isSimulated ? null : step.response, {
      note: isSimulated ? "Belum dikirim" : [status, step.sentAt].filter(Boolean).join(" | "),
      ...(isSimulated ? { empty: "Response tampil di sini setelah Kirim ke Staging." } : {}),
      ...(step.state === "sent"
        ? {
            empty: "Sudah terkirim sebelumnya. Buka kunjungannya di daftar untuk melihat response.",
          }
        : {}),
    });
    return $('<div class="exchange"></div>').append(request, response);
  }

  const STATE_LABELS = {
    update: "perubahan",
    sent: "sudah terkirim",
    found: "ditemukan di staging",
  };

  function createStepPanel(step, index, kind, open) {
    const content = $("<div></div>");
    const holder = $("<div></div>").append(content);
    if (step.message) $('<div class="step-message"></div>').text(step.message).appendTo(content);
    if (step.payload) {
      content.append(createExchange(step, kind));
    } else {
      $('<div class="step-message"></div>')
        .text("JSON tidak disimpan di riwayat karena memuat identitas pasien.")
        .appendTo(content);
    }
    const id =
      (kind === "send" || isStored(step)) && step.resourceId ? `, ID ${step.resourceId}` : "";
    const state = STATE_LABELS[step.state] ? ` - ${STATE_LABELS[step.state]}` : "";
    content.panel({
      title: escapeHtml(
        `${index + 1}. ${step.label} (${step.method} ${step.resource})${id}${state}`
      ),
      iconCls: step.ok ? "icon-ok" : "icon-error",
      collapsible: true,
      collapsed: !open,
    });
    return holder.children();
  }

  /** Panel yang sedang membuka atau menutup dihentikan dulu, karena EasyUI error bila isinya hilang. */
  const clearResult = (target) => $(target).find(".panel-body").stop(true).end().empty();

  function renderResult(target, { message, problems, steps }, kind) {
    const box = $('<div class="result"></div>').appendTo(clearResult(target));
    $('<p class="result-message"></p>').text(message).appendTo(box);
    if (problems.length) {
      const list = $('<ul class="problems"></ul>').appendTo(box);
      for (const { level, message: text } of problems) {
        $("<li></li>")
          .text(`${level === "error" ? "Salah" : "Catatan"}: ${text}`)
          .appendTo(list);
      }
    }
    if (kind === "check" && steps.length) {
      $("<p></p>")
        .text(
          "Request yang belum dikirim memakai data form. Saat dikirim, pasien, dokter, lokasi, dan " +
            "nomor registrasi diganti data uji, dan ID contoh diganti ID dari server."
        )
        .appendTo(box);
    }
    // Langkah baru yang pertama dan yang gagal langsung terbuka.
    const first = steps.findIndex((step) => !isStored(step));
    steps.forEach((step, index) => {
      box.append(createStepPanel(step, index, kind, index === first || !step.ok));
    });
  }

  const showResult = (result, kind) => renderResult("#result", result, kind);
  /** Request dan response kunjungan yang dibuka lagi, dari semua pengirimannya. */
  function showExchanges(steps = []) {
    if (steps.length === 0) return;
    const failed = steps.filter((step) => !step.ok).length;
    const message =
      `${steps.length - failed} request tersimpan di staging` +
      (failed ? `, ${failed} pernah ditolak atau gagal.` : ".");
    showResult({ message, problems: [], steps }, "send");
  }
  const showNothing = () => clearResult("#result").html(NO_RESULT);
  showNothing();

  window.App.visitResult = {
    isStored,
    render: renderResult,
    showResult,
    showExchanges,
    showNothing,
  };
});
