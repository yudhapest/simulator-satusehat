/*
 * Pilihan berkode angka ditulis sebagai pasangan, karena JavaScript mengurutkan ulang kunci angka.
 * Isian klinis menurut panduan Resume Medis (rawat jalan, IGD, rawat inap). Kuncinya sama dengan
 * skema di src/requests/simulator/clinicalRequest.ts, careSettingRequest.ts, dan assessmentRequest.ts.
 */
window.App.clinical = (function () {
  const YES_NO = { true: "Ya", false: "Tidak" };
  const { fields } = window.App;
  const code = { field: "code", title: "Kode", width: 110 };
  const loinc = (prompt) => ({ ...code, title: "Kode LOINC", prompt });
  const snomed = (system) => ({
    ...code,
    title: "Kode SNOMED CT",
    width: 120,
    prompt: "mis. 49727002",
    lookup: { system },
  });
  // Kode umum (92) tidak ada di daftar produk, jadi kodenya tetap boleh diketik.
  const kfa = { ...code, title: "Kode KFA", prompt: "mis. 93001019", lookup: { system: "kfa" } };
  const vital = (label, options) => ({ label, plugin: "numberbox", ...fields.number(options) });
  const name = { field: "name", title: "Nama resmi", width: 210 };

  const dateTime = (label) => ({ label, plugin: "datetimebox", ...fields.dateTime });
  const note = (label, height = 56) => ({ label, multiline: true, height });
  /** Kolom kedua untuk kode dan nama bahan kontras. */
  const contrast = {
    system: "kfa",
    fill: ({ code, name }) => ({ contrastCode: code, contrastName: name }),
  };

  const textboxes = {
    anamnesisAt: dateTime("Jam anamnesis"),
    physicalExamAt: dateTime("Jam periksa"),
    prescriptionReviewedAt: dateTime("Jam dikaji"),
    dietOrderedAt: dateTime("Jam diminta"),
    diagnosedAt: dateTime("Jam diagnosis"),
    triagedAt: dateTime("Jam triase"),
    observationAt: dateTime("Mulai observasi"),
    admissionOrderId: { label: "ID surat perintah", prompt: "ID ServiceRequest rawat inap" },
    arrivalTransportNote: { label: "Keterangan", prompt: "Untuk sarana lain-lain" },
    airway: { label: "Airway", prompt: "Jalan napas" },
    breathing: { label: "Breathing", prompt: "Pernapasan" },
    circulation: { label: "Circulation", prompt: "Sirkulasi" },
    disability: { label: "Disability", prompt: "Kesadaran dan saraf" },
    exposure: { label: "Exposure", prompt: "Pemeriksaan seluruh tubuh" },
    carePlan: note("Rencana rawat"),
    medicalInstruction: note("Instruksi medik"),
    fastingStartedAt: dateTime("Mulai puasa"),
    radiologyFastingStartedAt: dateTime("Mulai puasa"),
    contrastAllergyName: { label: "Bahan kontras" },
    contrastAllergyCode: { label: "Kode KFA", prompt: "mis. 91xxxxxx" },
    dischargeNote: { label: "Keterangan", prompt: "Untuk cara pulang Lainnya" },
    dischargePlan: note("Rencana"),
    admissionOrder: note("Isi perintah ranap"),
    admissionNote: { label: "Catatan ranap" },
    heartRate: vital("Nadi (/menit)"),
    respiratoryRate: vital("Napas (/menit)"),
    systolic: vital("Sistolik (mmHg)"),
    diastolic: vital("Diastolik (mmHg)"),
    temperature: vital("Suhu (°C)"),
    height: vital("Tinggi (cm)"),
    weight: vital("Berat (kg)"),
    bodySurfaceArea: vital("Luas tubuh (m²)"),
    followUpDate: { label: "Tanggal", plugin: "datebox", ...fields.date },
    followUpInstruction: { label: "Instruksi" },
    painScore: vital("Skor"),
    painLocation: { label: "Lokasi" },
    painCause: { label: "Penyebab" },
    painDuration: vital("Durasi"),
    painFrequency: { label: "Frekuensi", prompt: "mis. hilang timbul" },
    fallScore: vital("Skor"),
    surgeryStartedAt: dateTime("Mulai"),
    surgeryEndedAt: dateTime("Selesai"),
    surgeryCode: { label: "Kode ICD-9-CM", prompt: "mis. 47.09" },
    surgeryName: { label: "Nama operasi" },
    surgeryAnesthesia: { label: "Anestesi" },
    surgeryBloodLoss: { label: "Perdarahan", prompt: "mis. 50 mL" },
    surgeryPreDiagnosis: { label: "Dx praoperasi" },
    surgeryPostDiagnosis: { label: "Dx pascaoperasi" },
    surgeryPlanned: { label: "Rencana operasi" },
    surgeryIndication: { label: "Indikasi" },
    surgeryDescription: note("Uraian operasi", 160),
    surgeryFindings: note("Temuan"),
    surgeryComplications: { label: "Komplikasi" },
    surgerySpecimens: { label: "Jaringan diambil" },
    surgeryFluids: { label: "Cairan" },
    surgeryDrains: { label: "Drain" },
    surgeryImplants: { label: "Implan" },
    surgeryDisposition: { label: "Setelah operasi", prompt: "mis. ruang pulih" },
    surgeryPlan: note("Rencana"),
    dietInstruction: note("Anjuran"),
    hospitalCourse: note("Ringkasan"),
    healthcareServiceId: { label: "ID layanan", prompt: "ID HealthcareService, boleh kosong" },
    waitingLocationName: { label: "Ruang tunggu", prompt: "Kosong bila di kamarnya" },
    waitingLocationId: { label: "ID Location" },
    nortonScore: { ...vital("Skor Norton"), prompt: "5 sampai 20" },
    nutritionScore: vital("Skor gizi"),
    weightLoss: vital("BB turun (kg)"),
    psychologicalNote: { label: "Keterangan", prompt: "Untuk status Lainnya" },
    adlScore: { ...vital("Skor ADL"), prompt: "WHODAS 2.0" },
    illnessCourse: note("Perjalanan"),
    goal: note("Tujuan"),
    clinicalRationale: note("Rasional"),
    riskOutcomeName: { label: "Risiko", prompt: "Nama resmi SNOMED CT" },
    riskOutcomeCode: { label: "Kode SNOMED", prompt: "mis. 50960005" },
    riskProbability: { ...vital("Peluang (%)"), prompt: "0 sampai 100" },
    riskMitigation: note("Pencegahan"),
    procedureReportCode: { label: "Kode tindakan", prompt: "Kode ICD-9-CM di tabel tindakan" },
    prognosisSummary: note("Ringkasan prognosis"),
  };

  const EMPTY = ["", "Tidak diisi"];
  const FASTING = [EMPTY, ["F", "Puasa"], ["NF", "Tidak puasa"]];
  const CLASSES = [
    ["1", "Kelas 1"],
    ["2", "Kelas 2"],
    ["3", "Kelas 3"],
    ["vip", "VIP"],
    ["vvip", "VVIP"],
    ["kris-a", "KRIS A"],
    ["kris-b", "KRIS B"],
    ["kris-c", "KRIS C"],
  ];
  const CLASS_CHANGES = {
    "kelas-tetap": "Tetap",
    "naik-kelas": "Naik kelas",
    "turun-kelas": "Turun kelas",
    "titip-rawat": "Titip rawat",
  };
  const ANSWERS = { "": "-", yes: "Ya", no: "Tidak" };
  const NOVELTY = [EMPTY, ["new", "Baru"], ["returning", "Lama"], ["unknown", "Tidak diketahui"]];
  const nips = (label, options) => ({ label, options: [EMPTY, ...options] });
  const LIMB = [
    ["LA32283-6", "Rileks (0)"],
    ["LA32285-1", "Ditahan (0)"],
    ["LA32286-9", "Fleksi, tegang (1)"],
    ["LA32287-7", "Ekstensi, tegang (1)"],
  ];
  const comboboxes = {
    serviceType: {
      label: "Jenis layanan",
      options: [
        EMPTY,
        ["124", "Umum"],
        ["117", "Gawat darurat"],
        ["88", "Gigi umum"],
        ["221", "Bedah umum"],
        ["200", "Anak"],
        ["186", "Kebidanan dan kandungan"],
        ["165", "Jantung"],
        ["177", "Saraf"],
        ["217", "Mata"],
        ["219", "THT dan bedah kepala leher"],
        ["168", "Kulit"],
        ["417", "Jiwa"],
        ["218", "Bedah ortopedi"],
        ["216", "Bedah saraf"],
        ["220", "Bedah plastik"],
        ["215", "Bedah jantung dan toraks"],
        ["223", "Bedah pembuluh darah"],
        ["222", "Urologi"],
        ["184", "Paru dan toraks"],
        ["170", "Lambung, usus, dan hati"],
        ["176", "Ginjal"],
        ["169", "Endokrin"],
        ["581", "Hematologi"],
        ["182", "Reumatologi"],
        ["172", "Imunologi dan alergi"],
        ["173", "Penyakit infeksi"],
        ["171", "Geriatri"],
        ["181", "Rehabilitasi medik"],
        ["189", "Neonatologi dan perinatologi"],
        ["174", "Perawatan intensif"],
      ],
    },
    facilityNovelty: { label: "Di RS ini", options: NOVELTY },
    specialtyNovelty: { label: "Di spesialisasi", options: NOVELTY },
    episodeNovelty: { label: "Episode", options: NOVELTY },
    initialUpgradeClass: {
      label: "Perubahan kelas",
      fallback: "kelas-tetap",
      options: CLASS_CHANGES,
    },
    nutritionRisk: {
      label: "Hasil gizi",
      options: [EMPTY, ["OV000300", "Risiko malnutrisi tinggi"]],
    },
    psychological: {
      label: "Psikologis",
      options: [
        EMPTY,
        ["17326005", "Tidak ada kelainan"],
        ["48694002", "Cemas"],
        ["1402001", "Takut"],
        ["75408008", "Marah"],
        ["420038007", "Sedih"],
        ["74964007", "Lainnya"],
      ],
    },
    goalAchievement: {
      label: "Perkembangan",
      options: [
        EMPTY,
        ["in-progress", "Sedang berjalan"],
        ["improving", "Membaik"],
        ["worsening", "Memburuk"],
        ["no-change", "Tidak berubah"],
        ["achieved", "Tercapai"],
        ["not-achieved", "Tidak tercapai"],
      ],
    },
    riskType: {
      label: "Jenis penilaian",
      options: [EMPTY, ["709510001", "Risiko penyakit"], ["710770006", "Risiko perdarahan"]],
    },
    pain: { label: "Nyeri", options: [EMPTY, ["yes", "Ya"], ["no", "Tidak"]] },
    painScale: {
      label: "Skala",
      options: [
        EMPTY,
        ["nrs", "Angka 0-10 (NRS)"],
        ["wong-baker", "Wajah (Wong-Baker)"],
        ["nips", "Bayi (NIPS)"],
      ],
      onChange: (scale) => {
        $(".nips").toggle(scale === "nips");
        $(".pain-score").toggle(scale !== "nips");
        // Isian yang baru tampil belum punya ukuran.
        $(window).trigger("resize");
      },
    },
    painDurationUnit: {
      label: "Satuan durasi",
      fallback: "h",
      options: [
        ["min", "Menit"],
        ["h", "Jam"],
        ["d", "Hari"],
      ],
    },
    nipsFace: nips("Wajah", [
      ["LA32283-6", "Rileks (0)"],
      ["LA32299-2", "Meringis (1)"],
    ]),
    nipsCry: nips("Tangisan", [
      ["LA32300-8", "Tidak menangis (0)"],
      ["LA32301-6", "Merengek (1)"],
      ["LA32302-4", "Menangis keras (2)"],
    ]),
    nipsBreathing: nips("Napas", [
      ["LA32283-6", "Rileks (0)"],
      ["LA32284-4", "Berubah polanya (1)"],
    ]),
    nipsArms: nips("Lengan", LIMB),
    nipsLegs: nips("Tungkai", LIMB),
    nipsArousal: nips("Terjaga", [
      ["LA11864-8", "Tidur (0)"],
      ["LA32297-6", "Bangun, tenang (0)"],
      ["LA32298-4", "Rewel (1)"],
    ]),
    fallScale: {
      label: "Skala",
      options: [
        EMPTY,
        ["morse", "Morse (dewasa), 0-125"],
        ["humpty-dumpty", "Humpty Dumpty (anak), 7-23"],
        ["edmonson", "Edmonson (jiwa)"],
      ],
    },
    dietIntent: {
      label: "Tujuan",
      fallback: "proposal",
      options: [
        ["proposal", "Rekomendasi untuk pasien"],
        ["order", "Permintaan ke ahli gizi"],
      ],
    },
    arrivalTransport: {
      label: "Sarana datang",
      options: [
        EMPTY,
        ["ambulans", "Ambulans"],
        ["mobil", "Mobil"],
        ["motor", "Motor"],
        ["lain-lain", "Lain-lain"],
      ],
    },
    referralLetter: {
      label: "Surat rujukan",
      options: [EMPTY, ["yes", "Ada"], ["no", "Tidak ada"]],
    },
    triageLevel: {
      label: "Kondisi tiba",
      options: [
        EMPTY,
        ["resusitasi", "Resusitasi"],
        ["emergensi", "Emergensi"],
        ["urgent", "Urgent"],
        ["less-urgent", "Less urgent"],
        ["non-urgent", "Non urgent"],
        ["death-on-arrival", "Meninggal saat tiba (DOA)"],
      ],
    },
    triageCategory: {
      label: "Kategori triase",
      options: [
        EMPTY,
        ["merah", "Merah"],
        ["kuning", "Kuning"],
        ["hijau", "Hijau"],
        ["hitam", "Hitam"],
      ],
    },
    serviceClass: { label: "Kelas", options: [["", "Belum dipilih"], ...CLASSES] },
    admitSource: {
      label: "Asal pasien",
      options: [
        EMPTY,
        ["emd", "IGD"],
        ["outp", "Rawat jalan"],
        ["hosp-trans", "Rumah sakit lain"],
        ["gp", "Rujukan dokter umum"],
        ["mp", "Rujukan dokter"],
        ["born", "Lahir di rumah sakit"],
        ["other", "Lainnya"],
      ],
    },
    pregnancy: {
      label: "Status hamil",
      options: [EMPTY, ["77386006", "Hamil"], ["60001007", "Tidak hamil"]],
    },
    radiologyFasting: { label: "Puasa", options: FASTING },
    contrastAllergy: {
      label: "Alergi kontras",
      options: [EMPTY, ["active", "Ada, masih aktif"], ["inactive", "Pernah, tidak aktif"]],
    },
    dischargeCriteria: {
      label: "Kriteria",
      options: [EMPTY, ["OV000072", "Perawatan berkelanjutan atau panjang"]],
    },
    ambulance: {
      label: "Ambulans",
      options: [
        ["", "Tidak"],
        ["yes", "Ya, untuk rujukan"],
      ],
    },
    consciousness: {
      label: "Kesadaran",
      options: [
        ["", "Tidak diisi"],
        ["248234008", "Sadar penuh (Alert)"],
        ["300202002", "Respons terhadap suara"],
        ["450847001", "Respons terhadap nyeri"],
        ["422768004", "Tidak sadar"],
        ["130987000", "Gelisah atau bingung"],
        ["2776000", "Delirium"],
      ],
    },
    educations: {
      label: "Edukasi",
      multiple: true,
      options: [
        ["84635008", "Proses penyakit"],
        ["967006", "Obat"],
        ["410082002", "Rehabilitasi"],
        ["712651001", "Nyeri"],
        ["61310001", "Gizi"],
        ["698608004", "Cuci tangan"],
        ["362978005", "Penggunaan alat medis"],
      ],
    },
    prognosis: {
      label: "Prognosis",
      options: [
        ["", "Tidak diisi"],
        ["170968001", "Baik"],
        ["65872000", "Cukup"],
        ["67334001", "Perlu diwaspadai"],
        ["170969009", "Buruk"],
      ],
    },
    dischargeCondition: {
      label: "Kondisi pulang",
      options: [
        ["", "Tidak diisi"],
        ["359746009", "Stabil"],
        ["268910001", "Membaik"],
        ["162668006", "Tidak stabil"],
      ],
    },
    followUp: {
      label: "Tindak lanjut",
      options: [
        ["", "Tidak ada"],
        ["185389009", "Kontrol"],
        ["11429006", "Konsultasi"],
        ["737492002", "Rawat jalan lanjutan"],
        ["737481003", "Rawat inap di sini"],
        ["referral-outpatient", "Dirujuk, rawat jalan"],
        ["referral-inpatient", "Dirujuk, rawat inap"],
      ],
    },
  };

  const SITES = {
    kepala: "Kepala",
    mata: "Mata",
    telinga: "Telinga",
    hidung: "Hidung",
    rambut: "Rambut",
    bibir: "Bibir",
    "gigi-geligi": "Gigi geligi",
    lidah: "Lidah",
    "langit-langit": "Langit-langit",
    leher: "Leher",
    tenggorokan: "Tenggorokan",
    tonsil: "Tonsil",
    dada: "Dada",
    payudara: "Payudara",
    punggung: "Punggung",
    perut: "Perut",
    genital: "Genital",
    "anus-dubur": "Anus/dubur",
    "lengan-atas": "Lengan atas",
    "lengan-bawah": "Lengan bawah",
    "jari-tangan": "Jari tangan",
    "kuku-tangan": "Kuku tangan",
    "persendian-tangan": "Persendian tangan",
    "tungkai-atas": "Tungkai atas",
    "tungkai-bawah": "Tungkai bawah",
    "jari-kaki": "Jari kaki",
    "kuku-kaki": "Kuku kaki",
    "persendian-kaki": "Persendian kaki",
  };

  /** Hasil lab harus merujuk permintaan yang ada di tabel di atasnya. */
  const labOrderChoices = () =>
    $("#g_labOrders")
      .datagrid("getRows")
      .filter((row) => row.code)
      .map((row) => [row.code, `${row.code} ${row.name}`]);

  /** Pemberian obat harus merujuk obat yang ada di resep. */
  const drugChoices = () =>
    $("#g_prescriptions")
      .datagrid("getRows")
      .filter((row) => row.code)
      .map((row) => [row.code, `${row.code} ${row.name}`]);

  /** Hasil tindakan harus merujuk tindakan yang ada di tabel di atasnya. */
  const procedureChoices = () =>
    $("#g_procedures")
      .datagrid("getRows")
      .filter((row) => row.code)
      .map((row) => [row.code, `${row.code} ${row.name}`]);

  /** Baris dengan pertanyaan atau judul tetap; `key` adalah kolom yang ikut dikirim. */
  const withKey = (key, rows) => Object.assign(rows, { key });
  /** Pertanyaan resmi di src/requests/simulator/assessmentTerms.ts; di sini versi singkatnya. */
  const SCREENING = [
    ["sign", "Umum", "decubitus", "Berisiko dekubitus?"],
    ["sign", "Umum", "diarrhea", "Diare?"],
    ["sign", "Umum", "appetite", "Tidak nafsu makan (anoreksia)?"],
    ["sign", "Umum", "nausea", "Mual?"],
    ["sign", "Umum", "vomiting", "Muntah?"],
    ["sign", "Umum", "function", "Ada perubahan fungsi tubuh?"],
    ["sign", "Umum", "swallowing", "Sulit menelan?"],
    ["cough", "Batuk", "1", "Ada riwayat demam?"],
    ["cough", "Batuk", "2", "Berkeringat malam hari walau tanpa aktivitas?"],
    ["cough", "Batuk", "3", "Pernah bepergian dari daerah wabah?"],
    ["cough", "Batuk", "4", "Memakai obat jangka panjang?"],
    ["cough", "Batuk", "5", "Berat badan turun tanpa sebab yang diketahui?"],
    ["adult", "Gizi dewasa", "1", "Berat badan turun tanpa diinginkan dalam 6 bulan terakhir?"],
    ["adult", "Gizi dewasa", "2", "Asupan makan berkurang karena tidak nafsu makan?"],
    ["child", "Gizi anak", "1", "Tampak kurang gizi secara klinis?"],
    ["child", "Gizi anak", "2", "Berat badan turun dalam 1 bulan terakhir?"],
    ["child", "Gizi anak", "3", "Bayi di bawah 1 tahun: berat tidak naik 3 bulan terakhir?"],
    ["child", "Gizi anak", "4", "Diare >5x/hari, muntah >3x/hari, atau makan berkurang seminggu?"],
    ["child", "Gizi anak", "5", "Ada penyakit yang berisiko malnutrisi?"],
    ["pregnant", "Gizi ibu hamil", "1", "Asupan makan berkurang karena tidak nafsu makan?"],
    ["pregnant", "Gizi ibu hamil", "2", "Ada gangguan metabolisme?"],
    ["pregnant", "Gizi ibu hamil", "3", "Kenaikan berat badan kurang atau berlebih?"],
    ["pregnant", "Gizi ibu hamil", "4", "Hb di bawah 10 g/dL atau HCT di bawah 30%?"],
  ].map(([group, label, number, title]) => ({
    question: `${group}.${number}`,
    group: label,
    title,
    answer: "",
  }));
  const REPORT_SECTIONS = [
    ["complaintReason", "Keluhan utama dan alasan kunjungan"],
    ["complaint", "Keluhan utama"],
    ["reason", "Alasan kunjungan"],
    ["presentIllness", "Riwayat penyakit sekarang"],
    ["pastHistory", "Riwayat penyakit dahulu"],
    ["familyHistory", "Riwayat penyakit keluarga"],
    ["generalHistory", "Riwayat medis umum"],
    ["social", "Riwayat sosial"],
    ["medication", "Riwayat pengobatan"],
    ["systems", "Tinjauan sistem tubuh"],
    ["physicalExam", "Pemeriksaan fisik"],
    ["planned", "Tindakan yang direncanakan"],
    ["indications", "Indikasi"],
    ["anesthesia", "Anestesi"],
    ["description", "Uraian tindakan"],
    ["findings", "Temuan"],
    ["specimens", "Spesimen yang diambil"],
    ["implants", "Implan"],
    ["bloodLoss", "Perkiraan perdarahan"],
    ["complications", "Komplikasi"],
    ["postDiagnosis", "Diagnosis setelah tindakan"],
    ["disposition", "Penempatan pasien setelah tindakan"],
    ["assessment", "Penilaian"],
    ["assessmentPlan", "Penilaian dan rencana"],
    ["plan", "Rencana terapi"],
    ["procedures", "Riwayat tindakan"],
  ].map(([section, title]) => ({ section, title, text: "" }));

  const priority = {
    field: "priority",
    title: "Prioritas",
    width: 85,
    options: { routine: "Biasa", urgent: "Segera", asap: "Secepatnya", stat: "Cito" },
  };

  const route = {
    field: "route",
    title: "Cara pakai",
    width: 105,
    options: {
      "": "Pilih",
      O: "Oral",
      P: "Parenteral",
      R: "Rektal",
      N: "Nasal",
      SL: "Sublingual",
      V: "Vaginal",
      TD: "Transdermal",
      "inj.intramuscular": "Suntik otot (IM)",
      "inj.subcutaneous": "Suntik bawah kulit (SC)",
      ocular: "Mata",
      ointment: "Salep",
    },
  };
  const advice = {
    field: "advice",
    title: "Petunjuk",
    width: 150,
    options: [
      ["", "-"],
      ["311504000", "Sesudah atau saat makan"],
      ["311501008", "30-60 menit sebelum makan"],
      ["421769005", "Sesuai petunjuk"],
      ["421984009", "Sampai habis"],
      ["419303009", "Dengan banyak air"],
      ["418693002", "Ditelan utuh"],
      ["418639000", "Bisa menyebabkan kantuk"],
    ],
  };
  const dosing = [
    { field: "dose", title: "Dosis", width: 55, numeric: true },
    { field: "frequency", title: "Kali/hari", width: 70, numeric: "integer" },
    { field: "days", title: "Hari", width: 50, numeric: "integer" },
    { field: "quantity", title: "Jumlah", width: 60, numeric: true },
  ];
  const timeColumn = (field, title) => ({ field, title, width: 150, dateTime: true });
  const handover = [
    timeColumn("orderedAt", "Jam resep ditulis"),
    timeColumn("preparedAt", "Jam disiapkan"),
    timeColumn("handedOverAt", "Jam diserahkan"),
    { field: "dispensed", title: "Diserahkan", width: 85, options: YES_NO },
    { field: "takeHome", title: "Obat pulang", width: 85, options: YES_NO },
  ];
  const INGREDIENT_UNITS = { mg: "mg", g: "gram", mL: "mL", TAB: "Tablet", CAP: "Kapsul" };
  /** Bahan harus merujuk racikan yang ada di tabel di atasnya. */
  const compoundChoices = () =>
    $("#g_compounds")
      .datagrid("getRows")
      .filter((row) => row.name)
      .map((row) => [row.name, row.name]);

  const lastRow = (grid) => $(`#g_${grid}`).datagrid("getRows").at(-1);

  const grids = {
    doctors: {
      columns: [
        { field: "at", title: "Mulai jam", width: 150, dateTime: true },
        {
          field: "type",
          title: "Peran",
          width: 130,
          options: { ATND: "Pengganti DPJP", SPRF: "Rawat bersama" },
        },
        {
          field: "doctorName",
          title: "Dokter",
          width: 190,
          lookup: {
            system: "practitioner",
            fill: ({ code, name }) => ({ practitionerId: code, doctorName: name }),
          },
        },
        { field: "practitionerId", title: "No. IHS Dokter", width: 140 },
      ],
      newRow: () => ({ at: "", type: "ATND", doctorName: "", practitionerId: "" }),
    },
    screeningAnswers: {
      fixedRows: withKey("question", SCREENING),
      rownumbers: false,
      columns: [
        { field: "question", hidden: true, readOnly: true },
        { field: "group", title: "Kelompok", width: 110, readOnly: true },
        { field: "title", title: "Pertanyaan", width: 360, readOnly: true },
        { field: "answer", title: "Jawaban", width: 90, options: ANSWERS },
      ],
    },
    goalTargets: {
      columns: [
        loinc("mis. 718-7"),
        { ...name, title: "Yang diukur" },
        { field: "dueDate", title: "Target tanggal", width: 120, date: true },
      ],
      newRow: () => ({ code: "", name: "", dueDate: "" }),
    },
    dailyConditions: {
      fitColumns: false,
      columns: [
        snomed("snomed-complaint"),
        name,
        { field: "onsetAt", title: "Jam muncul", width: 150, dateTime: true },
        { field: "note", title: "Catatan", width: 150 },
        { field: "resolvedAt", title: "Jam hilang", width: 150, dateTime: true },
        { field: "resolvedNote", title: "Catatan saat hilang", width: 150 },
      ],
      newRow: () => ({ code: "", name: "", onsetAt: "" }),
    },
    procedureResults: {
      columns: [
        { field: "procedureCode", title: "Tindakan", width: 170, options: procedureChoices },
        {
          field: "component",
          title: "Penilaian",
          width: 260,
          options: [
            ["426783006", "EKG: irama sinus"],
            ["164889003", "EKG: fibrilasi atrium"],
            ["76388001", "EKG: elevasi ST"],
            ["26141007", "EKG: depresi ST"],
            ["59931005", "EKG: T terbalik"],
            ["164873001", "EKG: hipertrofi ventrikel kiri"],
            ["70822001", "Ekokardiografi: fraksi ejeksi (%)"],
            ["18024-0", "Ekokardiografi: diameter atrium kiri (mm)"],
            ["OC000132", "Ekokardiografi: LVH konsentrik"],
            ["OC000134", "Ekokardiografi: LVH eksentrik"],
            ["3545003", "Ekokardiografi: disfungsi diastolik"],
          ],
        },
        { field: "value", title: "Nilai", width: 120, prompt: "Ya, Tidak, atau angka" },
      ],
      newRow: () => ({
        procedureCode:
          (lastRow("procedureResults")?.procedureCode || lastRow("procedures")?.code) ?? "",
        component: "426783006",
        value: "",
      }),
    },
    procedureReport: {
      fixedRows: withKey("section", REPORT_SECTIONS),
      rownumbers: false,
      columns: [
        { field: "section", hidden: true, readOnly: true },
        { field: "title", title: "Bagian", width: 180, readOnly: true },
        { field: "text", title: "Isi", width: 380, multiline: true },
      ],
    },
    complaints: {
      columns: [
        {
          field: "type",
          title: "Jenis",
          width: 100,
          options: { chief: "Utama", accompanying: "Penyerta" },
        },
        snomed("snomed-complaint"),
        name,
        { field: "onsetAt", title: "Mulai", width: 150, dateTime: true },
        { field: "note", title: "Catatan", width: 130 },
      ],
      // Baris pertama biasanya keluhan utama.
      newRow: () => ({
        type: lastRow("complaints") ? "accompanying" : "chief",
        code: "",
        name: "",
      }),
    },
    histories: {
      columns: [
        {
          field: "type",
          title: "Jenis",
          width: 150,
          options: {
            "personal-active": "Pribadi, masih ada",
            "personal-inactive": "Pribadi, sudah sembuh",
            family: "Keluarga",
          },
        },
        snomed((row) => (row.type === "family" ? "snomed-family" : "snomed-history")),
        name,
        { field: "onsetAt", title: "Mulai", width: 150, dateTime: true },
        { field: "note", title: "Catatan", width: 130 },
      ],
      newRow: () => ({ type: "personal-active", code: "", name: "" }),
    },
    allergies: {
      columns: [
        {
          field: "category",
          title: "Jenis",
          width: 100,
          options: {
            medication: "Obat (KFA)",
            biologic: "Vaksin (KFA)",
            food: "Makanan (SNOMED)",
            environment: "Lingkungan (SNOMED)",
          },
        },
        {
          ...code,
          prompt: "KFA atau SNOMED",
          lookup: {
            system: ({ category }) =>
              ({ food: "snomed-food", environment: "snomed-environment" })[category] ?? "kfa",
          },
        },
        name,
        { field: "reaction", title: "Reaksi", width: 130 },
      ],
      newRow: () => ({ category: "medication", code: "", name: "", reaction: "" }),
    },
    medicationHistories: {
      columns: [
        kfa,
        name,
        {
          field: "status",
          title: "Status",
          width: 110,
          options: { active: "Masih diminum", completed: "Sudah selesai", stopped: "Dihentikan" },
        },
        {
          field: "category",
          title: "Didapat dari",
          width: 110,
          options: {
            "": "-",
            outpatient: "Rawat jalan",
            inpatient: "Rawat inap",
            community: "Beli sendiri",
          },
        },
        { field: "dosage", title: "Aturan pakai", width: 130 },
        { field: "takenAt", title: "Terakhir diminum", width: 150, dateTime: true },
        { field: "note", title: "Catatan", width: 130 },
      ],
      newRow: () => ({ code: "", name: "", status: "active", category: "", note: "" }),
    },
    examFindings: {
      columns: [
        { field: "site", title: "Bagian tubuh", width: 130, options: SITES },
        { field: "finding", title: "Hasil pemeriksaan", width: 320, multiline: true },
      ],
      newRow: () => ({ site: "kepala", finding: "" }),
    },
    labOrders: {
      fitColumns: false,
      columns: [
        loinc("mis. 58410-2"),
        { ...name, title: "Nama pemeriksaan", width: 190 },
        {
          field: "specimen",
          title: "Spesimen",
          width: 90,
          options: [
            ["119297000", "Darah"],
            ["119364003", "Serum"],
            ["119361006", "Plasma"],
            ["122575003", "Urine"],
            ["276833005", "Urine 24 jam"],
            ["119339001", "Feses"],
            ["119334006", "Dahak"],
            ["45710003", "Sputum"],
            ["122555007", "Darah vena"],
            ["122552005", "Darah arteri"],
            ["122554006", "Darah kapiler"],
            ["119294007", "Darah kering (DBS)"],
            ["258450006", "Cairan otak (LCS)"],
            ["418564007", "Cairan pleura"],
            ["309201001", "Cairan asites"],
            ["168139001", "Cairan peritoneal"],
            ["119332005", "Cairan sendi"],
            ["309051001", "Cairan tubuh"],
            ["119323008", "Nanah"],
            ["257261003", "Swab"],
            ["258500001", "Swab nasofaring"],
            ["258529004", "Swab tenggorok"],
            ["258520000", "Swab vagina"],
            ["258528007", "Swab rektal"],
            ["258530009", "Swab uretra"],
            ["119376003", "Jaringan"],
            ["258415003", "Biopsi"],
            ["119359002", "Sumsum tulang"],
            ["119347001", "Cairan semen"],
          ],
        },
        {
          field: "fasting",
          title: "Puasa",
          width: 80,
          options: { "": "-", F: "Ya", NF: "Tidak" },
        },
        priority,
        {
          field: "section",
          title: "Bagian lab",
          width: 110,
          options: {
            LAB: "Umum",
            HM: "Hematologi",
            CH: "Kimia klinik",
            MB: "Mikrobiologi",
            IMM: "Imunologi",
            CP: "Sitopatologi",
          },
        },
        {
          field: "method",
          title: "Cara ambil",
          width: 130,
          options: [
            ["", "-"],
            ["82078001", "Ambil darah"],
            ["396540005", "Flebotomi"],
            ["73416001", "Urine pancar tengah"],
            ["386089008", "Dahak dibatukkan"],
            ["312875005", "Swab serviks"],
          ],
        },
        {
          field: "site",
          title: "Lokasi ambil",
          width: 130,
          options: [
            ["", "-"],
            ["280388002", "Lipat siku"],
            ["128553008", "Vena antecubiti"],
          ],
        },
        { field: "volume", title: "Volume (mL)", width: 85, numeric: true },
        { field: "orderedAt", title: "Jam permintaan", width: 150, dateTime: true },
        { field: "collectedAt", title: "Jam ambil", width: 150, dateTime: true },
        timeColumn("fixedAt", "Jam fiksasi"),
        { field: "transportedAt", title: "Jam kirim", width: 150, dateTime: true },
        { field: "receivedAt", title: "Jam terima lab", width: 150, dateTime: true },
        timeColumn("processedAt", "Jam olah spesimen"),
        timeColumn("resultedAt", "Jam hasil keluar"),
        timeColumn("resultReceivedAt", "Jam hasil diterima"),
        { field: "condition", title: "Kondisi spesimen", width: 140 },
        { field: "note", title: "Catatan", width: 140 },
        { field: "conclusion", title: "Kesimpulan", width: 150, multiline: true },
      ],
      newRow: () => ({
        code: "",
        name: "",
        specimen: "119297000",
        fasting: "",
        priority: "routine",
        section: "LAB",
      }),
    },
    labResults: {
      fitColumns: false,
      columns: [
        { field: "orderCode", title: "Kode permintaan", width: 130, options: labOrderChoices },
        loinc("mis. 718-7"),
        { ...name, title: "Nama hasil", width: 170 },
        { field: "value", title: "Nilai", width: 80 },
        { field: "valueCode", title: "Kode nilai", width: 110, prompt: "LA... atau SNOMED" },
        {
          field: "unit",
          title: "Satuan UCUM",
          width: 100,
          prompt: "mis. g/dL",
        },
        {
          field: "interpretation",
          title: "Tafsiran",
          width: 85,
          options: {
            "": "-",
            N: "Normal",
            L: "Rendah",
            H: "Tinggi",
            LU: "Sangat rendah",
            HU: "Sangat tinggi",
            A: "Tidak normal",
            POS: "Positif",
            NEG: "Negatif",
          },
        },
        { field: "low", title: "Rujukan bawah", width: 95, numeric: "signed" },
        { field: "high", title: "Rujukan atas", width: 90, numeric: "signed" },
        { field: "referenceText", title: "Keterangan rujukan", width: 150 },
      ],
      newRow: () => ({
        orderCode: (lastRow("labResults")?.orderCode || lastRow("labOrders")?.code) ?? "",
        code: "",
        name: "",
        value: "",
        unit: "",
        interpretation: "",
      }),
    },
    radiologies: {
      fitColumns: false,
      columns: [
        loinc("mis. 30745-4"),
        { ...name, title: "Nama pemeriksaan", width: 150 },
        {
          field: "modality",
          title: "Modalitas",
          width: 90,
          options: { CR: "CR", DX: "DX", CT: "CT", MR: "MR", US: "USG", MG: "MG", PX: "Panoramik" },
        },
        { field: "aeTitle", title: "AE title alat", width: 100 },
        priority,
        timeColumn("orderedAt", "Jam permintaan"),
        { field: "scheduledAt", title: "Jam periksa", width: 150, dateTime: true },
        { field: "resultedAt", title: "Jam hasil", width: 150, dateTime: true },
        { field: "contrastCode", title: "KFA kontras", width: 110, lookup: contrast },
        { field: "contrastName", title: "Nama kontras", width: 140 },
        { field: "note", title: "Catatan", width: 130 },
        { field: "imagingStudyId", title: "ID ImagingStudy", width: 150 },
        { field: "result", title: "Hasil bacaan", width: 190, multiline: true },
        { field: "conclusion", title: "Kesimpulan", width: 140, multiline: true },
      ],
      newRow: () => ({ code: "", name: "", modality: "CR", priority: "routine" }),
    },
    procedures: {
      fitColumns: false,
      columns: [
        {
          field: "category",
          title: "Jenis",
          width: 100,
          options: [
            ["103693007", "Diagnostik"],
            ["277132007", "Terapi"],
            ["387713003", "Bedah"],
            ["373110003", "Gawat darurat"],
            ["409063005", "Konseling"],
          ],
        },
        {
          ...code,
          title: "Kode ICD-9-CM",
          prompt: "mis. 89.52",
        },
        name,
        priority,
        { field: "orderedAt", title: "Jam permintaan", width: 150, dateTime: true },
        { field: "startedAt", title: "Jam mulai", width: 150, dateTime: true },
        { field: "endedAt", title: "Jam selesai", width: 150, dateTime: true },
        { field: "note", title: "Catatan", width: 150 },
        {
          field: "exam",
          title: "Jenis hasil",
          width: 120,
          options: { "": "-", ekg: "EKG", echo: "Ekokardiografi" },
        },
        { field: "result", title: "Kesimpulan hasil", width: 190, multiline: true },
      ],
      newRow: () => ({ category: "103693007", code: "", name: "", priority: "routine" }),
    },
    prescriptions: {
      // Kolomnya banyak: digeser ke samping, bukan dipersempit.
      fitColumns: false,
      booleans: ["dispensed", "takeHome"],
      columns: [
        kfa,
        { ...name, title: "Nama obat", width: 200 },
        { field: "dose", title: "Dosis", width: 55, numeric: true },
        {
          field: "unit",
          title: "Satuan",
          width: 80,
          options: [
            ["", "Pilih"],
            ["TAB", "Tablet"],
            ["CAP", "Kapsul"],
            ["SUPP", "Supositoria"],
            ["POWD", "Serbuk"],
            ["mL", "mL"],
            ["g", "gram"],
            ["mg", "mg"],
            ["413516001", "Ampul"],
            ["415818006", "Vial"],
            ["418530008", "Tube"],
            ["419672006", "Botol"],
          ],
        },
        { field: "frequency", title: "Kali/hari", width: 70, numeric: "integer" },
        { field: "days", title: "Hari", width: 50, numeric: "integer" },
        { field: "quantity", title: "Jumlah", width: 60, numeric: true },
        route,
        { field: "instruction", title: "Aturan pakai", width: 160 },
        advice,
        {
          field: "course",
          title: "Lama terapi",
          width: 110,
          options: { "": "-", acute: "Jangka pendek", continuous: "Jangka panjang" },
        },
        {
          field: "when",
          title: "Waktu minum",
          width: 120,
          options: {
            "": "-",
            AC: "Sebelum makan",
            PC: "Sesudah makan",
            EVE: "Sore hari",
            NIGHT: "Malam hari",
          },
        },
        { field: "asNeeded", title: "Bila perlu untuk", width: 120, prompt: "mis. demam" },
        ...handover,
        {
          field: "firstDays",
          title: "Hari diserahkan dulu",
          width: 125,
          numeric: "integer",
          prompt: "Obat kronis",
        },
        { field: "lotNumber", title: "No. batch", width: 100 },
        { field: "expirationDate", title: "Kedaluwarsa", width: 110, date: true },
      ],
      newRow: () => ({
        code: "",
        name: "",
        dose: "1",
        unit: "TAB",
        frequency: "3",
        days: "",
        quantity: "",
        route: "O",
        instruction: "",
        dispensed: "true",
        takeHome: "true",
      }),
    },
    compounds: {
      fitColumns: false,
      booleans: ["dispensed", "takeHome"],
      columns: [
        { field: "name", title: "Nama racikan", width: 150, prompt: "mis. Puyer batuk" },
        {
          field: "type",
          title: "Cara racik",
          width: 170,
          options: { SD: "d.t.d. (takaran per satuan)", EP: "Non d.t.d. (dibagi rata)" },
        },
        {
          field: "form",
          title: "Bentuk jadi",
          width: 100,
          options: {
            BS019: "Kapsul",
            BS047: "Puyer",
            BS066: "Tablet",
            BS030: "Krim (g)",
            BS055: "Sirup (mL)",
          },
        },
        ...dosing,
        route,
        { field: "instruction", title: "Aturan pakai", width: 160 },
        advice,
        ...handover,
      ],
      newRow: () => ({
        name: "",
        type: "SD",
        form: "BS047",
        dose: "1",
        frequency: "3",
        days: "",
        quantity: "",
        route: "O",
        dispensed: "true",
        takeHome: "true",
      }),
    },
    compoundIngredients: {
      fitColumns: false,
      columns: [
        { field: "compoundName", title: "Racikan", width: 130, options: compoundChoices },
        { ...code, title: "KFA bahan", prompt: "91 (d.t.d.) atau 92/93" },
        { field: "name", title: "Nama bahan", width: 170 },
        { field: "amount", title: "Takaran", width: 70, numeric: true },
        { field: "unit", title: "Satuan", width: 75, options: INGREDIENT_UNITS },
        {
          field: "productCode",
          title: "KFA produk dipakai",
          width: 130,
          prompt: "mis. 93001019",
          lookup: {
            system: "kfa",
            fill: ({ code, name }) => ({ productCode: code, productName: name }),
          },
        },
        { field: "productName", title: "Nama produk", width: 170 },
        { field: "productAmount", title: "Jumlah dipakai", width: 95, numeric: true },
        { field: "productUnit", title: "Satuan", width: 75, options: INGREDIENT_UNITS },
      ],
      newRow: () => ({
        compoundName:
          (lastRow("compoundIngredients")?.compoundName || lastRow("compounds")?.name) ?? "",
        code: "",
        name: "",
        unit: "mg",
        productUnit: "TAB",
      }),
    },
    surgeryConditions: {
      columns: [
        {
          field: "type",
          title: "Jenis",
          width: 100,
          options: { complication: "Komplikasi", finding: "Temuan" },
        },
        {
          ...code,
          title: "Kode ICD-10",
          prompt: "mis. K35.8",
          lookup: { system: "icd10" },
        },
        { ...name, title: "Nama diagnosis" },
      ],
      newRow: () => ({ type: "complication", code: "", name: "" }),
    },
    dietItems: {
      columns: [
        {
          field: "type",
          title: "Jenis",
          width: 110,
          options: { type: "Jenis diet", nutrient: "Zat gizi", exclude: "Pantangan" },
        },
        snomed(
          ({ type }) =>
            ({ nutrient: "snomed-nutrient", exclude: "snomed-food" })[type] ?? "snomed-diet"
        ),
        name,
        { field: "amount", title: "Jumlah", width: 70, numeric: true },
        { field: "unit", title: "Satuan UCUM", width: 95, prompt: "mis. g" },
      ],
      newRow: () => ({ type: "type", code: "", name: "", amount: "", unit: "" }),
    },
    prescriptionReview: {
      // Pertanyaan resmi di src/requests/simulator/clinicalTerms.ts; di sini versi singkatnya.
      fixedRows: Object.assign(
        [
          ["1.1", "Nama, umur, jenis kelamin, berat, dan tinggi pasien sesuai?"],
          ["1.2", "Nama, nomor izin, alamat, dan paraf dokter sesuai?"],
          ["1.3", "Tanggal resep sesuai?"],
          ["1.4", "Ruangan asal resep sesuai?"],
          ["2.1", "Nama, bentuk, dan kekuatan obat sesuai?"],
          ["2.2", "Dosis dan jumlah obat sesuai?"],
          ["2.3", "Stabilitas obat sesuai?"],
          ["2.4", "Aturan dan cara pakai sesuai?"],
          ["3.1", "Indikasi, dosis, dan waktu pakai tepat?"],
          ["3.2", "Ada duplikasi pengobatan?"],
          ["3.3", "Ada alergi atau reaksi obat yang tidak dikehendaki?"],
          ["3.4", "Ada kontraindikasi?"],
          ["3.5", "Ada interaksi obat?"],
        ].map(([question, title]) => ({ question, title, answer: "" })),
        { key: "question" }
      ),
      rownumbers: false,
      columns: [
        { field: "question", title: "No.", width: 45, readOnly: true },
        { field: "title", title: "Pertanyaan", width: 380, readOnly: true },
        {
          field: "answer",
          title: "Jawaban",
          width: 90,
          options: ANSWERS,
        },
      ],
    },
    administrations: {
      fitColumns: false,
      columns: [
        { field: "prescriptionCode", title: "Obat di resep", width: 200, options: drugChoices },
        { field: "startedAt", title: "Jam mulai", width: 150, dateTime: true },
        { field: "endedAt", title: "Jam selesai", width: 150, dateTime: true },
        { field: "dose", title: "Dosis", width: 60, numeric: true },
        {
          field: "status",
          title: "Status",
          width: 110,
          options: {
            completed: "Sudah diberikan",
            "in-progress": "Sedang diberikan",
            "not-done": "Tidak diberikan",
            stopped: "Dihentikan",
            "on-hold": "Ditunda",
          },
        },
        { field: "note", title: "Catatan", width: 130 },
      ],
      newRow: () => {
        const drug = lastRow("prescriptions");
        return {
          prescriptionCode: drug?.code ?? "",
          startedAt: $("#f_inProgressAt").datetimebox("getValue"),
          dose: drug?.dose ?? "",
          status: "completed",
        };
      },
    },
    moves: {
      columns: [
        { field: "at", title: "Jam pindah", width: 150, dateTime: true },
        {
          field: "locationName",
          title: "Ruang tujuan",
          width: 170,
          lookup: {
            system: "location",
            fill: ({ code, name }) => ({ locationId: code, locationName: name }),
          },
        },
        { field: "locationId", title: "ID Location", width: 200 },
        {
          field: "serviceClass",
          title: "Kelas",
          width: 90,
          options: [["", "Tetap sama"], ...CLASSES],
        },
        {
          field: "upgradeClass",
          title: "Perubahan kelas",
          width: 110,
          options: CLASS_CHANGES,
        },
      ],
      newRow: () => ({ at: "", locationName: "", locationId: "", upgradeClass: "kelas-tetap" }),
    },
    devices: {
      fitColumns: false,
      booleans: ["dispensed"],
      columns: [
        { ...code, title: "Kode KFA", prompt: "mis. 83058452", lookup: { system: "kfa-device" } },
        { ...name, title: "Nama alkes" },
        { field: "quantity", title: "Jumlah", width: 65, numeric: true },
        { field: "dispensed", title: "Diserahkan", width: 90, options: YES_NO },
        timeColumn("orderedAt", "Jam permintaan"),
        timeColumn("preparedAt", "Jam disiapkan"),
        timeColumn("handedOverAt", "Jam diserahkan"),
        {
          field: "usage",
          title: "Pemakaian",
          width: 120,
          options: { "": "-", active: "Masih dipakai", completed: "Selesai dipakai" },
        },
        timeColumn("usedFrom", "Mulai dipakai"),
        timeColumn("usedUntil", "Selesai dipakai"),
        { field: "lotNumber", title: "No. lot", width: 100 },
        { field: "serialNumber", title: "No. seri", width: 110 },
        { field: "manufacturer", title: "Pabrik", width: 130 },
        { field: "note", title: "Catatan", width: 140 },
      ],
      newRow: () => ({ code: "", name: "", quantity: "1", dispensed: "true", usage: "" }),
    },
  };

  return { textboxes, comboboxes, grids };
})();
