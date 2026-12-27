/**
 * Kode resmi untuk skrining, pemeriksaan fungsional, tujuan perawatan, risiko, dan laporan tindakan,
 * diambil dari contoh request resmi SATUSEHAT (Postman) dan panduan Resume Medis.
 */

/** Encounter.serviceType (HL7 service-type). */
export const SERVICE_TYPES = {
  "124": "General Practice",
  "117": "Emergency Medical",
  "88": "General Dental",
  "165": "Cardiology",
  "168": "Dermatology",
  "169": "Endocrinology",
  "170": "Gastroenterology & Hepatology",
  "171": "Geriatric Medicine",
  "172": "Immunology & Allergy",
  "173": "Infectious Diseases",
  "174": "Intensive Care Medicine",
  "176": "Nephrology",
  "177": "Neurology",
  "181": "Rehabilitation Medicine",
  "182": "Rheumatology",
  "184": "Thoracic Medicine",
  "186": "Obstetrics & Gynaecology",
  "189": "Neonatology & Perinatology",
  "200": "Paediatric Medicine",
  "215": "Cardiothoracic Surgery",
  "216": "Neurosurgery",
  "217": "Ophthalmology",
  "218": "Orthopaedic Surgery",
  "219": "Otolaryngology/Head & Neck Surgery",
  "220": "Plastic & Reconstructive Surgery",
  "221": "Surgery - General",
  "222": "Urology",
  "223": "Vascular Surgery",
  "417": "Psychiatric",
  "581": "Haematology",
} as const;

/** Status kunjungan baru atau lama (SIRS Online). */
export const NOVELTY = ["new", "returning", "unknown"] as const;

/** Status psikologis (SNOMED CT), lengkap menurut panduan. */
export const PSYCHOLOGICAL_STATUSES = {
  "17326005": "Well in self",
  "48694002": "Feeling anxious",
  "1402001": "Afraid",
  "75408008": "Feeling angry",
  "420038007": "Feeling unhappy",
  "74964007": "Other",
} as const;
export const OTHER_PSYCHOLOGICAL = "74964007";

/** Perkembangan tujuan perawatan (HL7 goal-achievement). */
export const GOAL_ACHIEVEMENTS = {
  "in-progress": "In Progress",
  improving: "Improving",
  worsening: "Worsening",
  "no-change": "No Change",
  achieved: "Achieved",
  "not-achieved": "Not Achieved",
} as const;

/** Jenis penilaian risiko (SNOMED CT). */
export const RISK_TYPES = {
  "709510001": "Assessment of risk for disease",
  "710770006": "Identification of risk of haemorrhage",
} as const;

/** Tafsiran skrining gizi. Contoh resmi hanya menyebut risiko tinggi. */
export const NUTRITION_RISKS = { OV000300: "Risiko malnutrisi tinggi" } as const;

const snomed = (code: string, display: string) => ({ system: "snomed" as const, code, display });

/**
 * Pertanyaan skrining IGD yang dijawab Ya/Tidak. `questionnaire`: satu QuestionnaireResponse berisi
 * semua pertanyaannya. `observation`: satu Observation per pertanyaan.
 */
export const SCREENING_QUESTIONNAIRES = {
  cough: {
    label: "Skrining batuk",
    questionnaire: "Q0008",
    questions: {
      "cough.1": "Apakah memiliki riwayat demam?",
      "cough.2": "Apakah berkeringat pada malam hari walaupun tanpa aktivitas?",
      "cough.3": "Apakah memiliki riwayat berpergian dari daerah wabah?",
      "cough.4": "Apakah memiliki riwayat pemakaian obat jangka panjang?",
      "cough.5": "Apakah memiliki riwayat BB turun tanpa sebab yang diketahui?",
    },
  },
  child: {
    label: "Skrining gizi anak",
    questionnaire: "Q0014",
    questions: {
      "child.1":
        "Apakah pasien memiliki status nutrisi kurang atau buruk secara klinis? (anak kurus, mata cekung, wajah tampak tua, dll)",
      "child.2": "Apakah terdapat penurunan berat badan selama 1 bulan terakhir?",
      "child.3": "Untuk bayi usia < 1 tahun, apakah berat tidak naik selama 3 bulan terakhir?",
      "child.4":
        "Apakah terdapat salah satu dari kondisi berikut? (Diare (>5x per hari), Muntah (>3x per hari), Asupan makan berkurang selama 1 minggu terakhir)",
      "child.5":
        "Apakah terdapat penyakit atau keadaan yang mengakibatkan pasien beresiko mengalami malnutrisi?",
    },
  },
  adult: {
    label: "Skrining gizi dewasa",
    questionnaire: "Q0024",
    questions: {
      "adult.1":
        "Apakah pasien mengalami penurunan Berat Badan yang tidak diinginkan dalam 6 bulan terakhir?",
      "adult.2": "Apakah asupan makan berkurang karena tidak nafsu makan?",
    },
  },
  pregnant: {
    label: "Skrining gizi ibu hamil",
    questionnaire: "Q0025",
    questions: {
      "pregnant.1": "Apakah asupan makan berkurang karena tidak nafsu makan?",
      "pregnant.2": "Apakah ada gangguan metabolisme?",
      "pregnant.3": "Apakah ada pertambahan berat badan yang kurang atau lebih selama kehamilan?",
      "pregnant.4": "Apakah nilai Hb<10 g/dl atau HCT <30%?",
    },
  },
} as const;
export type ScreeningGroup = keyof typeof SCREENING_QUESTIONNAIRES;
export const NUTRITION_GROUPS = ["child", "adult", "pregnant"] as const;

export const SCREENING_OBSERVATIONS = {
  "sign.decubitus": {
    ...snomed("285304000", "At risk of pressure injury"),
    category: "exam",
    label: "Risiko dekubitus",
  },
  "sign.diarrhea": { ...snomed("62315008", "Diarrhea"), category: "survey", label: "Diare" },
  "sign.appetite": {
    ...snomed("79890006", "Loss of appetite"),
    category: "survey",
    label: "Anoreksia",
  },
  "sign.nausea": { ...snomed("422587007", "Nausea"), category: "survey", label: "Mual" },
  "sign.vomiting": { ...snomed("422400008", "Vomiting"), category: "survey", label: "Muntah" },
  "sign.function": {
    system: "kemkes",
    code: "OC000158",
    display: "Ada perubahan fungsional tubuh",
    category: "exam",
    label: "Perubahan fungsional",
  },
  "sign.swallowing": {
    ...snomed("288939007", "Difficulty swallowing"),
    category: "survey",
    label: "Kesulitan menelan",
  },
} as const;

export const SCREENING_KEYS = [
  ...Object.values(SCREENING_QUESTIONNAIRES).flatMap(({ questions }) => Object.keys(questions)),
  ...Object.keys(SCREENING_OBSERVATIONS),
] as [string, ...string[]];

/** Hasil tindakan diagnostik: Observation dan komponen yang ada di contoh resmi. */
export const PROCEDURE_EXAMS = {
  ekg: {
    system: "loinc",
    code: "34534-8",
    display: "12 lead EKG panel",
    label: "EKG",
  },
  echo: { ...snomed("40701008", "Echocardiography"), label: "Ekokardiografi" },
} as const;

export const EXAM_COMPONENTS = {
  "426783006": { ...snomed("426783006", "Electrocardiogram: sinus rhythm"), exam: "ekg" },
  "164889003": { ...snomed("164889003", "Electrocardiographic atrial fibrillation"), exam: "ekg" },
  "76388001": { ...snomed("76388001", "ST segment elevation"), exam: "ekg" },
  "26141007": { ...snomed("26141007", "ST segment depression"), exam: "ekg" },
  "59931005": { ...snomed("59931005", "Inverted T wave"), exam: "ekg" },
  "164873001": {
    ...snomed("164873001", "Electrocardiographic left ventricle hypertrophy"),
    exam: "ekg",
  },
  "70822001": {
    ...snomed("70822001", "Cardiac ejection fraction, function"),
    exam: "echo",
    unit: "%",
  },
  "18024-0": {
    system: "loinc",
    code: "18024-0",
    display: "Left atrial Diameter anterior-posterior systole by US.M-mode",
    exam: "echo",
    unit: "mm",
  },
  OC000132: {
    system: "kemkes",
    code: "OC000132",
    display: "Left Ventricular Hypertrophy (LVH) Konsentrik",
    exam: "echo",
  },
  OC000134: {
    system: "kemkes",
    code: "OC000134",
    display: "Left Ventricular Hypertrophy (LVH) Eksentrik",
    exam: "echo",
  },
  "3545003": { ...snomed("3545003", "Diastolic dysfunction"), exam: "echo" },
} as const satisfies Record<
  string,
  {
    system: "snomed" | "loinc" | "kemkes";
    code: string;
    display: string;
    exam: keyof typeof PROCEDURE_EXAMS;
    /** Ada satuan berarti isinya angka; tanpa satuan dijawab Ya/Tidak. */
    unit?: string;
  }
>;

const part = (title: string, code: string, display: string) => ({
  title: `${title} Section`,
  code,
  display,
});

/** Bagian naratif Laporan Tindakan (LOINC). Alergi dan tindakannya sendiri dirujuk otomatis. */
export const PROCEDURE_REPORT_SECTIONS = {
  anesthesia: part("Anesthesia", "59774-0", "Anesthesia"),
  assessment: part("Assessment", "51848-0", "Evaluation note"),
  assessmentPlan: part("Assessment and Plan", "51847-2", "Evaluation + Plan note"),
  description: part("Procedure Description", "29554-3", "Procedure Narrative"),
  indications: part(
    "Procedure Indications",
    "59768-2",
    "Procedure indications [Interpretation] Narrative"
  ),
  planned: part("Planned Procedure", "59772-4", "Planned procedure"),
  disposition: part("Procedure Disposition", "59775-7", "Procedure disposition Narrative"),
  bloodLoss: part(
    "Procedure Estimated Blood Loss",
    "59770-8",
    "Procedure estimated blood loss Narrative"
  ),
  findings: part("Procedure Findings", "59776-5", "Procedure findings Narrative"),
  implants: part("Procedure Implants", "59771-6", "Procedure implants Narrative"),
  specimens: part("Procedure Specimens Taken", "59773-2", "Procedure specimens taken Narrative"),
  postDiagnosis: part("Postprocedure Diagnosis", "59769-0", "Postprocedure diagnosis Narrative"),
  complaintReason: part(
    "Chief Complaint and Reason for Visit",
    "46239-0",
    "Chief complaint+Reason for visit Narrative"
  ),
  complaint: part("Chief Complaint", "10154-3", "Chief complaint Narrative - Reported"),
  complications: part("Complications", "55109-3", "Complications Document"),
  familyHistory: part("Family History", "10157-6", "History of family member diseases Narrative"),
  pastHistory: part("Past Medical History", "11348-0", "History of Past illness Narrative"),
  presentIllness: part(
    "History of Present Illness",
    "10164-2",
    "History of Present illness Narrative"
  ),
  generalHistory: part(
    "Medical (General) History",
    "11329-0",
    "History general Narrative - Reported"
  ),
  medication: part("Medication", "10160-0", "History of Medication use Narrative"),
  physicalExam: part("Physical Exam", "29545-1", "Physical findings Narrative"),
  plan: part("Plan of Treatment", "18776-5", "Plan of care note"),
  procedures: part("Procedures", "47519-4", "History of Procedures Document"),
  reason: part("Reason for Visit", "29299-5", "Reason for visit"),
  systems: part("Review of Systems", "10187-3", "Review of systems"),
  social: part("Social History", "29762-2", "Social history Narrative"),
} as const;
