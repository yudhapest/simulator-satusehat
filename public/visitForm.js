/* Form kunjungan: isian, tabel isian, dan tombol di dalamnya. */
$(function () {
  const { escapeHtml, createEmptyState, onClick, toChoices, createFormGrid, clinical, fields } =
    window.App;
  const TYPES = [
    ["rajal", "Rawat jalan"],
    ["igd", "IGD"],
    ["ranap", "Rawat inap"],
  ];
  const STATUS_LABELS = { arrived: "Datang", "in-progress": "Dilayani", finished: "Selesai" };
  /** Nama tahap dan jamnya berbeda di setiap jenis kunjungan. */
  const TIME_LABELS = {
    rajal: { arrivedAt: "Jam datang", inProgressAt: "Jam dilayani", finishedAt: "Jam selesai" },
    igd: { arrivedAt: "Jam datang", inProgressAt: "Jam dilayani", finishedAt: "Jam selesai" },
    ranap: {
      arrivedAt: "Jam menunggu",
      inProgressAt: "Jam masuk kamar",
      finishedAt: "Jam pulang",
    },
  };
  const layout = { width: "100%", labelWidth: 100 };
  /** Isian yang bisa diambil langsung dari SATUSEHAT, beserta kolom ID pasangannya. */
  const fromStaging = {
    patientName: { resource: "patient", idField: "patientIhsNumber" },
    doctorName: { resource: "practitioner", idField: "practitionerId" },
    locationName: { resource: "location", idField: "locationId" },
    contrastAllergyName: { resource: "medication", idField: "contrastAllergyCode" },
    waitingLocationName: { resource: "location", idField: "waitingLocationId" },
  };
  const textboxes = {
    // Dibuat server, supaya urut dan tidak ada nomor ganda.
    registrationNumber: { label: "No. Registrasi", readonly: true },
    patientName: { label: "Pasien" },
    patientIhsNumber: { label: "No. IHS Pasien" },
    doctorName: { label: "Dokter" },
    practitionerId: { label: "No. IHS Dokter" },
    locationName: { label: "Poli/ruang" },
    locationId: { label: "ID Location" },
    arrivedAt: { label: "Jam datang", plugin: "datetimebox", ...fields.dateTime },
    inProgressAt: {
      label: "Jam dilayani",
      plugin: "datetimebox",
      ...fields.dateTime,
    },
    finishedAt: { label: "Jam selesai", plugin: "datetimebox", ...fields.dateTime },
    ...clinical.textboxes,
  };
  const comboboxes = {
    visitType: { plugin: "radiogroup", options: TYPES, onChange: showVisitType },
    status: { label: "Status", options: STATUS_LABELS },
    dischargeDisposition: {
      label: "Cara pulang",
      options: [
        ["home", "Pulang"],
        ["other-hcf", "Dirujuk ke faskes lain"],
        ["aadvice", "Pulang atas permintaan sendiri"],
        ["exp-lt48h", "Meninggal kurang dari 48 jam"],
        ["exp-gt48h", "Meninggal 48 jam atau lebih"],
        ["416462003", "Luka-luka (IGD)"],
        ["TK000323", "Bukan gawat darurat (IGD)"],
        ["oth", "Lainnya"],
      ],
    },
    ...clinical.comboboxes,
  };
  /** Memanggil komponen EasyUI milik satu isian. */
  const callField = (name, ...args) =>
    $(`#f_${name}`)[
      name in comboboxes
        ? (comboboxes[name].plugin ?? "combobox")
        : (textboxes[name].plugin ?? "textbox")
    ](...args);
  for (const [name, { plugin, ...options }] of Object.entries(textboxes)) {
    const source = fromStaging[name];
    const getButton = source && {
      buttonText: "Get",
      buttonIcon: "icon-get",
      onClickButton: () =>
        window.App.pickStaging(source.resource, (row) => {
          $(`#f_${name}`).textbox("setValue", row.name);
          $(`#f_${source.idField}`).textbox("setValue", row.id);
        }),
    };
    callField(name, { ...layout, ...options, ...getButton, ...dateOptions(name, plugin) });
  }
  for (const [name, choice] of Object.entries(comboboxes)) {
    const { label, options, multiple = false, onChange, plugin } = choice;
    if (plugin === "radiogroup") {
      callField(name, {
        name: `radio_${name}`,
        labelWidth: 80,
        itemStyle: { height: 22, marginRight: 12 },
        data: toChoices(options).map(({ value, text }) => ({ value, label: text })),
        onChange,
      });
      continue;
    }
    $(`#f_${name}`).combobox({
      ...layout,
      label,
      multiple,
      editable: false,
      panelHeight: "auto",
      panelMaxHeight: 260,
      data: toChoices(options),
      ...(onChange && { onChange }),
    });
  }

  // Batas tanggal membaca jenis pasien, jadi dipasang setelah semua isian dibuat.
  limitDates();

  /** Menampilkan isian yang dipakai jenis kunjungan ini saja. */
  function showVisitType(type) {
    if (!TIME_LABELS[type]) return;
    $("[data-for]").each(function () {
      $(this).toggle($(this).data("for").split(" ").includes(type));
    });
    for (const [name, text] of Object.entries(TIME_LABELS[type])) {
      $(`#f_${name}`).parent().find(".textbox-label").text(text);
    }
    const triage = $("#input_tabs").tabs("getTab", "Triase").panel("options").tab;
    triage.toggle(type === "igd");
    resizeFields();
  }

  /** Tanggal tidak bisa diketik, jadi butuh tombol untuk mengosongkannya. */
  function dateOptions(name, plugin) {
    if (plugin !== "datebox" && plugin !== "datetimebox") return {};
    const clear = {
      text: "Kosongkan",
      handler: () => {
        callField(name, "setValue", "");
        callField(name, "hidePanel");
      },
    };
    return {
      buttons: [...$.fn[plugin].defaults.buttons, clear],
      // Batasnya mengikuti isian lain, jadi kalender digambar ulang setiap dibuka.
      onShowPanel: () => callField(name, "calendar").calendar({}),
    };
  }

  /** Tanggal di luar urutan kunjungan tidak bisa dipilih. Jamnya diperiksa di server. */
  function limitDates() {
    // Batas terlama di panduan SATUSEHAT, sama dengan visitRules.ts.
    const EARLIEST = "2014-06-03";
    const day = (name) => callField(name, "getValue").slice(0, 10);
    const today = () => fields.formatDate(new Date());
    const isEmergency = () => callField("visitType", "getValue") === "igd";
    const limits = {
      arrivedAt: () => [EARLIEST, today()],
      triagedAt: () => [day("arrivedAt"), today()],
      inProgressAt: () => [
        (isEmergency() && day("triagedAt")) || day("arrivedAt") || EARLIEST,
        today(),
      ],
      observationAt: () => [day("inProgressAt") || EARLIEST, today()],
      // Puasa bisa dimulai sehari sebelum datang.
      fastingStartedAt: () => [EARLIEST, today()],
      radiologyFastingStartedAt: () => [EARLIEST, today()],
      surgeryStartedAt: () => [day("inProgressAt") || EARLIEST, today()],
      surgeryEndedAt: () => [day("surgeryStartedAt") || EARLIEST, today()],
      anamnesisAt: () => [day("arrivedAt") || EARLIEST, today()],
      physicalExamAt: () => [day("arrivedAt") || EARLIEST, today()],
      prescriptionReviewedAt: () => [day("arrivedAt") || EARLIEST, today()],
      dietOrderedAt: () => [day("arrivedAt") || EARLIEST, today()],
      diagnosedAt: () => [day("arrivedAt") || EARLIEST, today()],
      finishedAt: () => [day("inProgressAt") || day("arrivedAt") || EARLIEST, today()],
      followUpDate: () => [day("finishedAt") || day("arrivedAt") || EARLIEST, ""],
    };
    for (const [name, limit] of Object.entries(limits)) {
      callField(name, "calendar").calendar({
        validator: (date) => {
          const [min, max] = limit();
          const value = fields.formatDate(date);
          return value >= min && (!max || value <= max);
        },
      });
    }
  }

  let selected = null;

  /** Membuka satu kunjungan di form. */
  function fill(visit) {
    selected = visit;
    for (const name of Object.keys(textboxes)) {
      callField(name, "setValue", visit[name] ?? "");
    }
    for (const [name, { multiple, fallback = "" }] of Object.entries(comboboxes)) {
      const value = visit[name] ?? (multiple ? [] : fallback);
      callField(name, multiple ? "setValues" : "setValue", value);
    }
    for (const [name, grid] of Object.entries(grids)) {
      // Pilihan di editor berupa teks.
      const toText = (row) =>
        Object.fromEntries(Object.entries(row).map(([key, value]) => [key, String(value)]));
      grid.load((visit[name] ?? []).map(toText));
    }
    $("#form_empty").hide();
    $("#form_body").show();
    $("#input_tabs").tabs("resize").tabs("select", 0);
    // Isi yang sama dengan sebelumnya tidak memicu onChange.
    showVisitType(callField("visitType", "getValue"));
  }

  /** Komponen yang dibuat saat tersembunyi belum punya ukuran. */
  function resizeFields() {
    const tab = $("#input_tabs").tabs("getSelected");
    for (const name of Object.keys({ ...textboxes, ...comboboxes })) {
      if (name !== "visitType" && tab.find(`#f_${name}`).length) callField(name, "resize");
    }
    for (const { grid } of Object.values(grids)) {
      if ($.contains(tab[0], grid[0])) grid.datagrid("resize");
    }
  }

  /** Kolom yang hanya keterangan tidak dikirim, kecuali kuncinya. */
  const isSent = (fixedRows) => (column) => !column.readOnly || column.field === fixedRows?.key;

  function read() {
    const form = {};
    for (const name of Object.keys(textboxes)) form[name] = callField(name, "getValue");
    for (const [name, { multiple }] of Object.entries(comboboxes)) {
      form[name] = callField(name, multiple ? "getValues" : "getValue");
    }
    for (const [name, grid] of Object.entries(grids)) {
      const { columns, fixedRows, booleans = [] } = gridOptions[name];
      form[name] = grid.rows().map((row) =>
        Object.fromEntries(
          columns.filter(isSent(fixedRows)).map(({ field }) => {
            const value = row[field] ?? "";
            return [field, booleans.includes(field) ? value === "true" : value];
          })
        )
      );
    }
    return form;
  }

  // ---------- Tabel ----------
  /** Baris pertama menjadi diagnosis primer. */
  const firstIsPrimary = () => String(grids.diagnoses.rows().length === 0);
  const gridOptions = {
    diagnoses: {
      tools: [
        { id: "btn_icd_pick", text: "Pilih ICD-10", iconCls: "icon-icd" },
        ...(window.App.icdReady()
          ? [{ id: "btn_icd_names", text: "Get Nama", iconCls: "icon-get" }]
          : []),
      ],
      newRow: () => ({ code: "", name: "", primary: firstIsPrimary() }),
      booleans: ["primary"],
      columns: [
        {
          field: "code",
          title: "Kode ICD-10",
          width: 110,
          prompt: "mis. J06.9",
          lookup: { system: "icd10" },
        },
        { field: "name", title: "Nama diagnosis", width: 220 },
        {
          field: "primary",
          title: "Jenis",
          width: 100,
          options: { true: "Primer", false: "Sekunder" },
        },
        {
          field: "certainty",
          title: "Kepastian",
          width: 110,
          options: { "": "Ditegakkan", provisional: "Diagnosis kerja", differential: "Banding" },
        },
        { field: "onsetAt", title: "Mulai sakit", width: 150, dateTime: true },
        { field: "note", title: "Catatan", width: 150 },
      ],
    },
    ...clinical.grids,
    prescriptions: {
      ...clinical.grids.prescriptions,
      tools: [{ id: "btn_drug_pick", text: "Get Obat", iconCls: "icon-get" }],
    },
    radiologies: {
      ...clinical.grids.radiologies,
      tools: [{ id: "btn_dicom", text: "Uji PACS", iconCls: "icon-dicom" }],
    },
    prescriptionReview: {
      ...clinical.grids.prescriptionReview,
      tools: [{ id: "btn_review_ok", text: "Semua sesuai", iconCls: "icon-ok" }],
    },
    devices: {
      ...clinical.grids.devices,
      tools: [{ id: "btn_device_pick", text: "Get Alkes", iconCls: "icon-get" }],
    },
  };
  const grids = {};
  for (const [name, options] of Object.entries(gridOptions)) {
    const mappingTool = {
      text: "Mapping",
      iconCls: "icon-mapping",
      handler: () => window.App.openMapping(name),
    };
    const tools = [...(options.tools ?? []), mappingTool];
    grids[name] = createFormGrid(`#g_${name}`, { ...options, tools });
  }
  $("#input_tabs").tabs({ onSelect: resizeFields });
  window.App.showMapping({ fields: { ...textboxes, ...comboboxes }, grids: gridOptions });
  $(window).on("resize", () => selected && resizeFields());

  /** Menambah baris dari katalog KFA di staging. */
  function addFromStaging(resource, gridName) {
    if (!selected) return;
    window.App.pickStaging(resource, ({ id, name }) => {
      const { add, edit } = grids[gridName];
      edit(add({ ...clinical.grids[gridName].newRow(), code: id, name }));
    });
  }
  onClick("#btn_drug_pick", () => addFromStaging("medication", "prescriptions"));
  onClick("#btn_device_pick", () => addFromStaging("device", "devices"));

  onClick("#btn_dicom", () => window.App.openDicomTest());
  /** Pertanyaan 3.2 sampai 3.5 menanyakan masalah, jadi jawaban yang baik adalah Tidak. */
  onClick("#btn_review_ok", () => {
    const { rows, load } = grids.prescriptionReview;
    const isProblem = ({ question }) => ["3.2", "3.3", "3.4", "3.5"].includes(question);
    load(rows().map((row) => ({ ...row, answer: isProblem(row) ? "no" : "yes" })));
  });

  onClick("#btn_icd_pick", () => {
    if (!selected) return;
    const { add } = grids.diagnoses;
    window.App.pickIcd(({ code, name }) => add({ code, name, primary: firstIsPrimary() }));
  });

  /** Mengganti kode dan nama tiap baris dengan yang resmi dari WHO, mis. J069 menjadi J06.9. */
  onClick("#btn_icd_names", async () => {
    if (!selected) return;
    const visit = selected;
    const { grid } = grids.diagnoses;
    const rows = grids.diagnoses.rows().filter((row) => row.code?.trim());
    const failures = [];
    $("#btn_icd_names").linkbutton("disable");
    await Promise.all(
      rows.map(async (row) => {
        try {
          const entry = await window.App.getIcd(row.code);
          const index = grid.datagrid("getRowIndex", row);
          // Kunjungan lain bisa sudah dibuka, atau barisnya dihapus, selama menunggu.
          if (visit === selected && index >= 0) grid.datagrid("updateRow", { index, row: entry });
        } catch (xhr) {
          failures.push(escapeHtml(window.App.errorMessage(xhr)));
        }
      })
    );
    $("#btn_icd_names").linkbutton("enable");
    if (failures.length) {
      $.messager.alert("ICD-10", [...new Set(failures)].join("<br>"), "warning");
    }
  });

  $("#form_empty").html(
    createEmptyState(
      "application_form_edit",
      "Belum ada kunjungan dipilih",
      "Pilih kunjungan di daftar, atau tekan Kunjungan Baru."
    )
  );

  /** Menutup form tanpa menghapus isinya di server. */
  function close() {
    selected = null;
    $("#form_body").hide();
    $("#form_empty").show();
  }

  window.App.visitForm = {
    TYPES,
    STATUS_LABELS,
    fill,
    read,
    close,
    /** Kunjungan yang sedang dibuka, atau null. */
    getSelected: () => selected,
    getRegistrationNumber: () => callField("registrationNumber", "getValue").trim(),
    setValue: (name, value) => callField(name, "setValue", value),
  };
});
