/**
 * Kode resmi yang bisa dipilih di form dan nama resminya (`display`), diambil dari contoh request
 * panduan SATUSEHAT. Skema form memakai kuncinya, alur pengiriman memakai namanya.
 */

/** Spesimen laboratorium (SNOMED CT). */
export const SPECIMENS = {
  "119297000": "Blood specimen",
  "119364003": "Serum specimen",
  "119361006": "Plasma specimen",
  "122575003": "Urine specimen",
  "276833005": "24 hour urine specimen",
  "119339001": "Stool specimen",
  "119334006": "Sputum specimen",
  "45710003": "Sputum",
  "122555007": "Venous blood specimen",
  "122552005": "Arterial blood specimen",
  "122554006": "Capillary blood specimen",
  "119294007": "Dried blood specimen",
  "258450006": "Cerebrospinal fluid specimen",
  "418564007": "Pleural fluid specimen",
  "309201001": "Ascitic fluid specimen",
  "168139001": "Peritoneal fluid specimen",
  "119332005": "Synovial fluid specimen",
  "309051001": "Body fluid specimen",
  "119323008": "Pus specimen",
  "257261003": "Swab",
  "258500001": "Nasopharyngeal swab",
  "258529004": "Throat swab",
  "258520000": "Vaginal swab",
  "258528007": "Rectal swab",
  "258530009": "Urethral swab",
  "119376003": "Tissue specimen",
  "258415003": "Biopsy specimen",
  "119359002": "Bone marrow specimen",
  "119347001": "Seminal fluid specimen",
} as const;

/** Cara pengambilan spesimen (SNOMED CT). */
export const COLLECTION_METHODS = {
  "82078001": "Collection of blood specimen for laboratory",
  "396540005": "Phlebotomy",
  "73416001": "Urine specimen collection, clean catch",
  "386089008": "Collection of coughed sputum",
  "312875005": "Taking cervical swab",
} as const;

/** Lokasi pengambilan spesimen (SNOMED CT). */
export const COLLECTION_SITES = {
  "280388002": "Structure of skin crease of elbow region",
  "128553008": "Structure of antecubital vein",
} as const;

export const FASTING = {
  F: "Patient was fasting prior to the procedure.",
  NF: "The patient indicated they did not fast prior to the procedure.",
} as const;

export const INTERPRETATIONS = {
  N: "Normal",
  L: "Low",
  H: "High",
  LU: "Significantly low",
  HU: "Significantly high",
  A: "Abnormal",
  POS: "Positive",
  NEG: "Negative",
} as const;

/** Bagian laboratorium pada DiagnosticReport (HL7 v2-0074). */
export const LAB_SECTIONS = {
  LAB: "Laboratory",
  HM: "Hematology",
  CH: "Chemistry",
  MB: "Microbiology",
  IMM: "Immunology",
  CP: "Cytopathology",
} as const;

export const MODALITIES = {
  CR: "Computed Radiography",
  DX: "Digital Radiography",
  CT: "Computed Tomography",
  MR: "Magnetic Resonance",
  US: "Ultrasound",
  MG: "Mammography",
  PX: "Panoramic X-Ray",
} as const;

export const PREGNANCY_STATUSES = {
  "77386006": "Pregnancy",
  "60001007": "Not pregnant",
} as const;

export const PROCEDURE_CATEGORIES = {
  "103693007": "Diagnostic procedure",
  "277132007": "Therapeutic procedure",
  "387713003": "Surgical procedure",
  "373110003": "Emergency procedure",
  "409063005": "Counseling",
} as const;

/** Rute pemberian obat (WHO ATC). */
export const ROUTES = {
  O: "Oral",
  P: "Parenteral",
  R: "Rectal",
  N: "Nasal",
  SL: "Sublingual/buccal/oromucosal",
  V: "Vaginal",
  TD: "Transdermal",
  "inj.intramuscular": "Injection Intramuscular",
  "inj.subcutaneous": "Injection Subcutaneous",
  ocular: "Ocular",
  ointment: "Ointment",
} as const;

/** Satuan dosis dan jumlah obat: sediaan (HL7), UCUM, atau kemasan (SNOMED CT). */
export const DOSE_UNITS = [
  "TAB",
  "CAP",
  "SUPP",
  "POWD",
  "mL",
  "g",
  "mg",
  "413516001",
  "415818006",
  "418530008",
  "419672006",
] as const;

/** Jenis racikan (medication-type) dan awalan KFA bahan pada resepnya. */
export const COMPOUND_TYPES = {
  /** d.t.d.: takaran bahan ditulis per satuan jadi, bahannya zat aktif. */
  SD: { display: "Gives of such doses", prefix: "91" },
  /** Non d.t.d.: bahan dibagi rata, bahannya produk obat. */
  EP: { display: "Divide into equal parts", prefix: "92 atau 93" },
} as const;

/** Bentuk sediaan racikan (medication-form) dan satuannya. */
export const COMPOUND_FORMS = {
  BS019: { display: "Kapsul", unit: "CAP" },
  BS047: { display: "Serbuk Oral", unit: "POWD" },
  BS066: { display: "Tablet", unit: "TAB" },
  BS030: { display: "Krim", unit: "g" },
  BS055: { display: "Sirup", unit: "mL" },
} as const satisfies Record<string, { display: string; unit: (typeof DOSE_UNITS)[number] }>;

/** Satuan bahan racikan. */
export const INGREDIENT_UNITS = ["mg", "g", "mL", "TAB", "CAP"] as const;

/** Waktu minum obat (HL7 EventTiming), yang dipakai contoh resmi. */
export const DOSE_TIMES = ["AC", "PC", "EVE", "NIGHT"] as const;

export const THERAPY_COURSES = {
  acute: "Short course (acute) therapy",
  continuous: "Continuous long term therapy",
} as const;

/** Petunjuk tambahan pada resep (SNOMED CT). */
export const DOSAGE_ADVICE = {
  "311504000": "With or after food",
  "311501008": "Half to one hour before food",
  "421769005": "Follow directions",
  "421984009": "Until finished",
  "419303009": "With plenty of water",
  "418693002": "Swallowed whole, not chewed",
  "418639000": "Warning. May cause drowsiness",
} as const;

/** Pertanyaan Pengkajian Resep (Questionnaire Q0007), dikelompokkan seperti di panduan. */
export const PRESCRIPTION_REVIEW = [
  {
    linkId: "1",
    text: "Persyaratan Administrasi",
    questions: {
      "1.1": "Apakah nama, umur, jenis kelamin, berat badan dan tinggi badan pasien sudah sesuai?",
      "1.2": "Apakah nama, nomor ijin, alamat dan paraf dokter sudah sesuai?",
      "1.3": "Apakah tanggal resep sudah sesuai?",
      "1.4": "Apakah ruangan/unit asal resep sudah sesuai?",
    },
  },
  {
    linkId: "2",
    text: "Persyaratan Farmasetik",
    questions: {
      "2.1": "Apakah nama obat, bentuk dan kekuatan sediaan sudah sesuai?",
      "2.2": "Apakah dosis dan jumlah obat sudah sesuai?",
      "2.3": "Apakah stabilitas obat sudah sesuai?",
      "2.4": "Apakah aturan dan cara penggunaan obat sudah sesuai?",
    },
  },
  {
    linkId: "3",
    text: "Persyaratan Klinis",
    questions: {
      "3.1": "Apakah ketepatan indikasi, dosis, dan waktu penggunaan obat sudah sesuai?",
      "3.2": "Apakah terdapat duplikasi pengobatan?",
      "3.3": "Apakah terdapat alergi dan reaksi obat yang tidak dikehendaki (ROTD)?",
      "3.4": "Apakah terdapat kontraindikasi pengobatan?",
      "3.5": "Apakah terdapat dampak interaksi obat?",
    },
  },
] as const;

export const REVIEW_QUESTIONS = [
  ...["1.1", "1.2", "1.3", "1.4", "2.1", "2.2", "2.3", "2.4"],
  ...["3.1", "3.2", "3.3", "3.4", "3.5"],
] as [string, ...string[]];

/** Pertanyaan yang dijawab ada/tidak; sisanya dijawab Sesuai/Tidak Sesuai. */
export const REVIEW_FINDINGS: readonly string[] = ["3.2", "3.3", "3.4", "3.5"];

export const EDUCATIONS = {
  "84635008": "Disease process or condition education",
  "967006": "Medication education",
  "410082002": "Rehabilitation therapy education",
  "712651001": "Education about pain",
  "61310001": "Nutrition education",
  "698608004": "Hand washing education",
  "362978005": "Medical equipment or device education",
} as const;

export const PROGNOSES = {
  "170968001": "Prognosis good",
  "65872000": "Fair prognosis",
  "67334001": "Guarded prognosis",
  "170969009": "Prognosis bad",
} as const;

export const DISCHARGE_CONDITIONS = {
  "359746009": "Patient's condition stable",
  "162668006": "Patient's condition unstable",
  "268910001": "Patient's condition improved",
} as const;

export const DISCHARGE_CRITERIA = {
  OV000072: "Pasien dengan perawatan berkelanjutan atau panjang",
} as const;

const INPATIENT_CARE = { code: "737481003", display: "Inpatient care management" };
const OUTPATIENT_CARE = { code: "737492002", display: "Outpatient care management" };

/** Tindak lanjut (SNOMED CT). `referral`: ke faskes lain; `admission`: butuh surat perintah ranap. */
export const FOLLOW_UPS = {
  "185389009": { code: "185389009", display: "Follow-up visit" },
  "11429006": { code: "11429006", display: "Consultation" },
  "737492002": OUTPATIENT_CARE,
  "737481003": { ...INPATIENT_CARE, admission: true },
  "referral-outpatient": { ...OUTPATIENT_CARE, referral: true },
  "referral-inpatient": { ...INPATIENT_CARE, referral: true },
} as const satisfies Record<
  string,
  { code: string; display: string; referral?: true; admission?: true }
>;

/** Skala nyeri dan rentang skornya (panduan IGD). NIPS dihitung dari jawabannya. */
export const PAIN_SCALES = {
  nrs: { system: "snomed", code: "1172399009", display: "Numeric rating scale score", max: 10 },
  "wong-baker": {
    system: "loinc",
    code: "38221-8",
    display: "Pain severity Wong-Baker FACES pain rating scale",
    max: 10,
  },
  nips: {
    system: "loinc",
    code: "101967-8",
    display: "Neonatal infant pain scale panel (NIPS)",
    max: 7,
  },
} as const;

const RELAXED = { display: "Relaxed", score: 0 };
const LIMB = {
  "LA32283-6": RELAXED,
  "LA32285-1": { display: "Restrained", score: 0 },
  "LA32286-9": { display: "Flexed (tense or rigid)", score: 1 },
  "LA32287-7": { display: "Extended (tense or rigid)", score: 1 },
} as const;

/** Penilaian NIPS untuk bayi; kuncinya sama dengan nama isian form. */
export const NIPS_ITEMS = {
  nipsFace: {
    code: "95624-3",
    display: "Facial expression",
    answers: { "LA32283-6": RELAXED, "LA32299-2": { display: "Grimace", score: 1 } },
  },
  nipsCry: {
    code: "95622-7",
    display: "Cry",
    answers: {
      "LA32300-8": { display: "No cry", score: 0 },
      "LA32301-6": { display: "Whimper", score: 1 },
      "LA32302-4": { display: "Vigorous cry", score: 2 },
    },
  },
  nipsBreathing: {
    code: "98009-4",
    display: "Breathing patterns",
    answers: {
      "LA32283-6": RELAXED,
      "LA32284-4": {
        display:
          "Change in breathing (e.g., indrawing, irregular, faster than usual, gagging, or breath holding)",
        score: 1,
      },
    },
  },
  nipsArms: { code: "98010-2", display: "Arms", answers: LIMB },
  nipsLegs: { code: "98011-0", display: "Legs", answers: LIMB },
  nipsArousal: {
    code: "95623-5",
    display: "State of arousal",
    answers: {
      "LA11864-8": { display: "Sleeping", score: 0 },
      "LA32297-6": { display: "Awake (quiet)", score: 0 },
      "LA32298-4": { display: "Fussy (alert, restless, and/or thrashing)", score: 1 },
    },
  },
} as const;

/** Kajian risiko jatuh (panduan IGD). `levels` diurutkan dari skor tertinggi. */
export const FALL_SCALES = {
  morse: {
    system: "loinc",
    code: "59461-4",
    display: "Fall risk level [Morse Fall Scale]",
    min: 0,
    levels: [
      { from: 45, code: "OI000028", display: "≥ 45 (Risiko tinggi)" },
      { from: 25, code: "OI000027", display: "25 - 44 (Risiko sedang)" },
      { from: 0, code: "OI000026", display: "0 - 24 (Risiko rendah)" },
    ],
  },
  "humpty-dumpty": {
    system: "kemkes",
    code: "OC000035",
    display: "Humpty Dumpty Scale",
    min: 7,
    levels: [
      { from: 12, code: "OI000022", display: "≥ 12 (Risiko tinggi)" },
      { from: 7, code: "OI000021", display: "7 - 11 (Risiko rendah)" },
    ],
  },
  edmonson: {
    system: "kemkes",
    code: "OC000036",
    display: "Edmonson Psychiatric Fall Risk Assessment",
    min: 0,
    levels: [
      { from: 90, code: "OI000024", display: "≥ 90 (Risiko tinggi)" },
      { from: 0, code: "OI000023", display: "0 - 89 (Risiko rendah)" },
    ],
  },
} as const;

/** Bagian naratif Laporan Operasi (LOINC); kuncinya sama dengan nama isian form. */
export const SURGERY_SECTIONS = {
  surgeryAnesthesia: { title: "Anesthesia Section", code: "59774-0", display: "Anesthesia" },
  surgeryComplications: {
    title: "Complications Section",
    code: "55109-3",
    display: "Complications Document",
  },
  surgeryPreDiagnosis: {
    title: "Preoperative Diagnosis Section",
    code: "10219-4",
    display: "Surgical operation note preoperative diagnosis Narrative",
  },
  surgeryName: {
    title: "Operative Note Surgical Procedure Section",
    code: "10223-6",
    display: "Surgical operation note surgical procedure Narrative",
  },
  surgeryPlanned: {
    title: "Planned Procedure Section",
    code: "59772-4",
    display: "Planned procedure",
  },
  surgeryIndication: {
    title: "Procedure Indications Section",
    code: "59768-2",
    display: "Procedure indications [Interpretation] Narrative",
  },
  surgeryDescription: {
    title: "Procedure Description Section",
    code: "29554-3",
    display: "Procedure Narrative",
  },
  surgeryBloodLoss: {
    title: "Procedure Estimated Blood Loss Section",
    code: "59770-8",
    display: "Procedure estimated blood loss Narrative",
  },
  surgeryFindings: {
    title: "Procedure Findings Section",
    code: "59776-5",
    display: "Procedure findings Narrative",
  },
  surgerySpecimens: {
    title: "Procedure Specimens Taken Section",
    code: "59773-2",
    display: "Procedure specimens taken Narrative",
  },
  surgeryFluids: {
    title: "Operative Note Fluids Section",
    code: "10216-0",
    display: "Operative Note Fluids",
  },
  surgeryDrains: { title: "Surgical Drains Section", code: "11537-8", display: "Surgical Drains" },
  surgeryImplants: {
    title: "Procedure Implants Section",
    code: "59771-6",
    display: "Procedure implants Narrative",
  },
  surgeryDisposition: {
    title: "Procedure Disposition Section",
    code: "59775-7",
    display: "Procedure disposition Narrative",
  },
  surgeryPostDiagnosis: {
    title: "Postoperative Diagnosis Section",
    code: "10218-6",
    display: "Surgical operation note postoperative diagnosis Narrative",
  },
  surgeryPlan: {
    title: "Plan of Treatment Section",
    code: "18776-5",
    display: "Plan of care note",
  },
} as const;
