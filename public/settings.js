/* Layar Pengaturan: server SATUSEHAT, kunci WHO, dan DICOM Router. */
$(function () {
  const { escapeHtml, request, withProgress, onClick, toChoices, errorMessage } = window.App;
  const WHO_URL = "https://icd.who.int/icdapi";

  /** Bentuk isian per tab. `path` sama dengan bentuk di src/requests/simulator/settingsRequest.ts. */
  const accountFields = (server) => [
    { path: `satusehat.${server}.organizationId`, label: "Organization ID" },
    { path: `satusehat.${server}.clientId`, label: "Client ID" },
    { path: `satusehat.${server}.clientSecret`, label: "Client secret", secret: true },
  ];
  const TABS = [
    {
      title: "SATUSEHAT",
      target: "satusehat",
      groups: [
        {
          legend: "Server yang dipakai",
          note: "Produksi hanya untuk melihat data lewat Get. Tombol Kirim hanya jalan di Staging, supaya data percobaan tidak masuk rekam medis asli.",
          fields: [
            {
              path: "satusehat.environment",
              label: "Server",
              options: { staging: "Staging", production: "Produksi (hanya baca)" },
            },
          ],
        },
        { legend: "Kredensial staging", fields: accountFields("staging") },
        { legend: "Kredensial produksi", fields: accountFields("production") },
      ],
    },
    {
      title: "WHO ICD",
      target: "icd",
      groups: [
        {
          legend: "Kunci WHO ICD API",
          note: "Gratis, tetapi harus didaftarkan dengan email Anda sendiri.",
          steps: [
            `Buka <a href="${WHO_URL}" target="_blank" rel="noopener noreferrer">icd.who.int/icdapi</a>, tekan Register, lalu isi email dan password.`,
            "Buka email verifikasi dari WHO dan tekan tautannya.",
            "Masuk lagi, setujui syarat pemakaian, lalu buka View API access key.",
            "Salin ClientId dan ClientSecret ke bawah, lalu tekan Test Koneksi.",
          ],
          fields: [
            { path: "icd.clientId", label: "Client ID" },
            { path: "icd.clientSecret", label: "Client secret", secret: true },
          ],
        },
      ],
    },
    {
      title: "PACS / DICOM Router",
      target: "dicom",
      groups: [
        {
          legend: "Tujuan gambar uji",
          note: "Alamat DICOM Router SATUSEHAT di jaringan Anda. AE title dan port ada di pengaturan router. AE title simulator mungkin perlu didaftarkan di sana.",
          fields: [
            { path: "dicom.host", label: "Alamat router", prompt: "mis. 192.168.1.10" },
            { path: "dicom.port", label: "Port" },
            { path: "dicom.calledAe", label: "AE title router" },
            { path: "dicom.callingAe", label: "AE title simulator" },
          ],
        },
      ],
    },
  ];
  const FIELDS = TABS.flatMap((tab) => tab.groups.flatMap((group) => group.fields));

  const read = (object, path) => path.split(".").reduce((value, key) => value?.[key], object);
  function write(object, path, value) {
    const keys = path.split(".");
    const last = keys.pop();
    keys.reduce((target, key) => (target[key] ??= {}), object)[last] = value;
  }
  /** "satusehat.staging.clientSecret" -> "satusehat.staging.hasClientSecret" */
  const savedPath = (path) =>
    path.replace(/\.(\w)(\w*)$/, (_, a, b) => `.has${a.toUpperCase()}${b}`);

  function createField(field, view) {
    const { path, label, options, secret, prompt } = field;
    const input = $("<input>");
    const holder = $("<div></div>").append(input);
    const layout = { width: "100%", labelWidth: 120, label };
    field.input = input;
    // EasyUI butuh elemennya sudah ada di halaman.
    return {
      holder,
      init: () => {
        if (options) {
          input.combobox({
            ...layout,
            editable: false,
            panelHeight: "auto",
            data: toChoices(options),
            value: String(read(view, path)),
          });
        } else if (secret) createSecret(field, layout, read(view, savedPath(path)));
        else input.textbox({ ...layout, prompt, value: String(read(view, path) ?? "") });
      },
    };
  }

  /** Isi yang tersimpan tidak pernah dikirim ke layar; yang tampil hanya keterangannya. */
  function createSecret(field, layout, saved) {
    const { input } = field;
    field.cleared = false;
    const setPrompt = (prompt) => input.passwordbox({ prompt });
    input.passwordbox({
      ...layout,
      showEye: true,
      prompt: saved ? "Tersimpan. Isi hanya bila ingin mengganti." : "Belum diisi",
      icons: [
        {
          iconCls: "icon-clear",
          handler: () => {
            input.passwordbox("clear");
            field.cleared = true;
            setPrompt("Akan dikosongkan saat disimpan");
          },
        },
      ],
    });
    input.passwordbox("textbox").attr("autocomplete", "new-password");
  }

  function readBody() {
    const body = {};
    for (const { path, input, options, secret, cleared } of FIELDS) {
      const value = input[options ? "combobox" : secret ? "passwordbox" : "textbox"]("getValue");
      if (secret) write(body, path, value || (cleared ? "" : null));
      else write(body, path, value);
    }
    return body;
  }

  /** Aplikasi dirakit ulang setelah menyimpan; halaman dimuat ulang begitu ia menyala lagi. */
  async function waitForRestart(before) {
    for (let attempt = 0; attempt < 60; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      const health = await request("GET", "/health").catch(() => null);
      if (health && health.startedAt !== before) return true;
    }
    return false;
  }

  async function save(dialog) {
    const saved = await withProgress("Menyimpan dan menyambung ulang...", async () => {
      const { startedAt } = await request("GET", "/health").catch(() => ({}));
      await request("PUT", "/simulator/settings", readBody());
      return { restarted: await waitForRestart(startedAt) };
    });
    if (!saved) return;
    dialog.dialog("close");
    if (saved.restarted) window.location.reload();
    else {
      $.messager.alert(
        "Tersimpan",
        "Pengaturan tersimpan, tetapi aplikasi belum menyala lagi. Jalankan ulang aplikasinya.",
        "warning"
      );
    }
  }

  async function test(target, status) {
    status.text("Mencoba koneksi...");
    try {
      const { ok, message } = await request("POST", "/simulator/settings/test", {
        target,
        settings: readBody(),
      });
      status.text(`${ok ? "Berhasil" : "Gagal"}: ${message}`);
    } catch (xhr) {
      status.text(errorMessage(xhr));
    }
  }

  function createTab({ title, target, groups }, view, tabs) {
    const pane = $('<div class="pane"></div>');
    const created = [];
    for (const { legend, note, steps, fields } of groups) {
      const box = $("<fieldset></fieldset>").append($("<legend></legend>").text(legend));
      if (note) $("<p></p>").text(note).appendTo(box);
      if (steps) {
        // Teks tetap dari berkas ini, bukan isian pengguna.
        $("<ol class='steps'></ol>")
          .append(steps.map((step) => $("<li></li>").html(step)))
          .appendTo(box);
      }
      const column = $('<div class="form-column"></div>').appendTo(box);
      for (const field of fields) {
        const item = createField(field, view);
        column.append(item.holder);
        created.push(item);
      }
      pane.append(box);
    }
    const status = $('<span role="status"></span>');
    const button = $("<a href='javascript:void(0)'></a>");
    pane.append($('<div class="bar"></div>').append(button, status));
    $("<div></div>").attr("title", title).append(pane).appendTo(tabs);
    return () => {
      created.forEach((item) => item.init());
      button.linkbutton({
        text: "Test Koneksi",
        iconCls: "icon-connect",
        onClick: () => test(target, status),
      });
    };
  }

  window.App.openSettings = async (tabTitle) => {
    const view = await withProgress("Membaca pengaturan...", () =>
      request("GET", "/simulator/settings")
    );
    if (!view) return;
    const dialog = $("<div></div>").appendTo("body");
    const tabs = $("<div></div>").appendTo(dialog);
    const starters = TABS.map((tab) => createTab(tab, view, tabs));
    dialog.dialog({
      title: escapeHtml("Pengaturan"),
      iconCls: "icon-settings",
      width: Math.min(680, window.innerWidth - 24),
      height: Math.min(620, window.innerHeight - 24),
      modal: true,
      buttons: [
        { text: "Simpan", iconCls: "icon-ok", handler: () => save(dialog) },
        { text: "Batal", iconCls: "icon-clear", handler: () => dialog.dialog("close") },
      ],
      onClose: () => dialog.dialog("destroy"),
    });
    starters.forEach((start) => start());
    tabs.tabs({
      fit: true,
      border: false,
      // Isian di tab tersembunyi belum punya ukuran saat dibuat.
      onSelect: () => {
        for (const { input, options } of FIELDS) {
          if (input.is(":hidden") && input.next().is(":visible")) {
            input[options ? "combobox" : "textbox"]("resize", "100%");
          }
        }
      },
    });
    if (tabTitle) tabs.tabs("select", tabTitle);
  };

  onClick("#btn_settings", () => window.App.openSettings());
});
