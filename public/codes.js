/* Pemilih kode: KFA, Location, dan Practitioner dari SATUSEHAT, ICD-10 dari WHO, SNOMED CT umum dari berkas ini. */
$(function () {
  const { escapeHtml, createEmptyState } = window.App;

  const LABELS = {
    icd10: "ICD-10",
    kfa: "KFA",
    "kfa-device": "KFA alkes",
    location: "Location",
    practitioner: "Practitioner",
    "snomed-complaint": "SNOMED CT keluhan",
    "snomed-history": "SNOMED CT riwayat penyakit",
    "snomed-family": "SNOMED CT riwayat keluarga",
    "snomed-food": "SNOMED CT alergi makanan",
    "snomed-environment": "SNOMED CT alergi lingkungan",
    "snomed-diet": "SNOMED CT jenis diet",
    "snomed-condition": "SNOMED CT kondisi pasien",
    "snomed-risk": "SNOMED CT risiko",
    "snomed-nutrient": "SNOMED CT zat gizi",
    "kfa-substance": "KFA zat aktif",
  };

  /**
   * Kode SNOMED CT yang umum: [kode, nama resmi, arti]. Diperiksa aktif di tx.fhir.org (Desember
   * 2026). Daftarnya tidak lengkap, jadi kode lain tetap boleh diketik.
   */
  const SNOMED = {
    "snomed-complaint": [
      ["49727002", "Cough", "Batuk"],
      ["386661006", "Fever", "Demam"],
      ["25064002", "Headache", "Sakit kepala"],
      ["267036007", "Dyspnea", "Sesak napas"],
      ["21522001", "Abdominal pain", "Nyeri perut"],
      ["29857009", "Chest pain", "Nyeri dada"],
      ["404640003", "Dizziness", "Pusing"],
      ["162397003", "Pain in throat", "Nyeri tenggorokan"],
      ["161891005", "Backache", "Nyeri punggung"],
      ["422587007", "Nausea", "Mual"],
      ["422400008", "Vomiting", "Muntah"],
      ["62315008", "Diarrhea", "Diare"],
      ["14760008", "Constipation", "Sembelit"],
      ["271807003", "Eruption", "Ruam kulit"],
      ["418363000", "Itching of skin", "Gatal"],
      ["64531003", "Nasal discharge", "Pilek"],
      ["57676002", "Pain of joint", "Nyeri sendi"],
      ["68962001", "Muscle pain", "Nyeri otot"],
      ["84229001", "Fatigue", "Lelah"],
      ["193462001", "Insomnia", "Susah tidur"],
      ["80313002", "Palpitations", "Berdebar"],
      ["60862001", "Tinnitus", "Telinga berdenging"],
      ["49650001", "Dysuria", "Nyeri saat berkemih"],
    ],
    "snomed-history": [
      ["161501007", "H/O: hypertension", "Riwayat hipertensi"],
      ["161445009", "H/O: diabetes mellitus", "Riwayat diabetes"],
      ["161527007", "H/O: asthma", "Riwayat asma"],
      ["266995000", "H/O: cardiovascular disease", "Riwayat penyakit jantung dan pembuluh darah"],
      ["275552000", "H/O: kidney disease", "Riwayat penyakit ginjal"],
    ],
    "snomed-family": [
      ["160357008", "FH: Hypertension", "Hipertensi pada keluarga"],
      ["160303001", "Family history of diabetes mellitus", "Diabetes pada keluarga"],
      ["160377001", "Family history of asthma", "Asma pada keluarga"],
      ["266894000", "FH: Cardiovascular disease", "Penyakit jantung pada keluarga"],
      ["275937001", "Family history of malignant neoplasm", "Kanker pada keluarga"],
    ],
    "snomed-food": [
      ["762952008", "Peanut", "Kacang tanah"],
      ["227493005", "Cashew nut", "Kacang mete"],
      ["102263004", "Eggs (edible)", "Telur"],
      ["3718001", "Cow's milk", "Susu sapi"],
      ["44027008", "Seafood", "Makanan laut"],
      ["735029006", "Shellfish", "Kerang, udang, dan kepiting"],
      ["1296980001", "Soft drink", "Minuman bersoda"],
    ],
    "snomed-environment": [
      ["260147004", "House dust mite", "Tungau debu rumah"],
      ["256259004", "Pollen", "Serbuk sari"],
      ["256277009", "Grass pollen", "Serbuk sari rumput"],
      ["260152009", "Cat dander", "Bulu kucing"],
    ],
    "snomed-diet": [
      ["435731000124108", "Liquid diet", "Makanan cair"],
      ["386619000", "Low sodium diet", "Rendah garam"],
      ["160670007", "Diabetic diet", "Diet diabetes"],
      ["16208003", "Low fat diet", "Rendah lemak"],
      ["435701000124100", "Energy modified diet", "Energi disesuaikan"],
      ["437091000124100", "Calcium modified diet", "Kalsium disesuaikan"],
      ["113148007", "Fluid intake encouragement", "Dianjurkan banyak minum"],
    ],
    "snomed-nutrient": [
      ["258790008", "cal", "Kalori"],
      ["88878007", "Protein", "Protein"],
      ["256674009", "Fat", "Lemak"],
      ["2331003", "Carbohydrate", "Karbohidrat"],
      ["444695006", "Mineral water", "Air mineral"],
    ],
  };

  function searchSnomed(system, search) {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    const rows = SNOMED[system]
      .filter((entry) => words.every((word) => entry.join(" ").toLowerCase().includes(word)))
      .map(([code, name, note]) => ({ code, name, note }));
    return { total: rows.length, rows };
  }

  /** Diambil dengan Get dari SATUSEHAT. */
  const GET_RESOURCES = {
    kfa: "medication",
    "kfa-device": "device",
    location: "location",
    practitioner: "practitioner",
  };

  window.App.canPickCode = (system) =>
    system in SNOMED ||
    (system in GET_RESOURCES && window.App.canGet()) ||
    (system === "icd10" && window.App.icdReady());

  /** Membuka daftar kode; `onPick` dipanggil dengan `{ code, name }`. */
  window.App.pickCode = (system, onPick) => {
    if (system in GET_RESOURCES && window.App.canGet()) {
      window.App.pickStaging(GET_RESOURCES[system], ({ id, name }) => onPick({ code: id, name }));
      return;
    }
    if (system === "icd10" && window.App.icdReady()) {
      window.App.pickIcd(onPick);
      return;
    }
    if (!window.App.canPickCode(system)) {
      $.messager.alert(
        "Daftar kode belum tersedia",
        `Daftar ${LABELS[system]} belum bisa diambil. Atur sambungannya di Pengaturan, atau ketik kodenya langsung.`,
        "info"
      );
      return;
    }

    const dialog = $("<div></div>").appendTo("body");
    const grid = $("<table></table>").appendTo(dialog);
    const search = $('<input style="width:260px">');
    const toolbar = $('<div class="toolbar"></div>').append(search).appendTo("body");
    const pick = (row) => {
      if (!row) return;
      onPick(row);
      dialog.dialog("close");
    };

    dialog.dialog({
      title: `Pilih ${LABELS[system]}`,
      iconCls: "icon-icd",
      width: Math.min(760, window.innerWidth - 24),
      height: Math.min(480, window.innerHeight - 24),
      modal: true,
      buttons: [
        { text: "Pilih", iconCls: "icon-ok", handler: () => pick(grid.datagrid("getSelected")) },
        { text: "Batal", iconCls: "icon-clear", handler: () => dialog.dialog("close") },
      ],
      onClose: () => dialog.dialog("destroy"),
    });
    search.searchbox({
      prompt: "Cari kode atau nama",
      searcher: (value) => grid.datagrid("loadData", searchSnomed(system, value)),
    });
    grid.datagrid({
      data: searchSnomed(system, ""),
      toolbar,
      fit: true,
      border: false,
      singleSelect: true,
      fitColumns: true,
      nowrap: false,
      emptyMsg: createEmptyState("magnifier", "Kode tidak ditemukan", "Coba kode atau nama lain."),
      onDblClickRow: (_index, row) => pick(row),
      columns: [
        [
          { field: "code", title: "Kode", width: 90 },
          { field: "name", title: "Nama resmi", width: 300 },
          { field: "note", title: "Keterangan", width: 200 },
        ].map((column) => ({ ...column, formatter: escapeHtml })),
      ],
    });
    search.searchbox("textbox").trigger("focus");
  };
});
