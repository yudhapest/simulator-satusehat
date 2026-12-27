import { LOINC_SYSTEM } from "@digitalmedika/satusehat";
import {
  concept,
  linksTo,
  narrative,
  officialNumber,
  references,
  TERMINOLOGY,
  type ClinicalContext,
  type ResumeSection,
} from "./flowContext";

const TYPES = {
  rajal: ["88645-7", "Outpatient hospital Discharge summary", "Resume Medis Rawat Jalan"],
  igd: [
    "97663-9",
    "Emergency medicine Emergency department Discharge summary",
    "Resume Medis Gawat Darurat",
  ],
  ranap: ["34105-7", "Hospital Discharge summary", "Resume Medis Rawat Inap"],
} as const;

interface Part {
  title: string;
  code?: ReturnType<typeof concept>;
  entry?: { reference: string }[];
  text?: ReturnType<typeof narrative>;
  section?: Part[];
}

const loinc = (code: string, display: string) => concept(LOINC_SYSTEM, code, display);
const kemkes = (code: string, display: string) => concept(TERMINOLOGY, code, display);

/**
 * Dokumen Resume Medis: merangkum resource yang sudah dikirim pada kunjungan ini menurut bagian di
 * panduan. Bagian yang tidak ada isinya tidak ditulis.
 */
export async function sendResume(context: ClinicalContext) {
  const { client, identity, form, post, resultAt, sent } = context;
  const { subject, encounter, practitioner, organization } = references(context);
  const [typeCode, typeDisplay, title] = TYPES[form.visitType];

  const part = (
    heading: string,
    code: Part["code"] | null,
    ...sections: ResumeSection[]
  ): Part[] => {
    const entry = sections.flatMap(sent);
    return entry.length ? [{ title: heading, ...(code ? { code } : {}), entry }] : [];
  };
  const group = (heading: string, code: Part["code"] | null, ...parts: Part[][]): Part[] => {
    const section = parts.flat();
    return section.length ? [{ title: heading, ...(code ? { code } : {}), section }] : [];
  };
  const emergency = form.visitType === "igd";
  const functional = loinc("47420-5", "Functional status assessment note");
  const finalDiagnosis = loinc("78375-3", "Discharge diagnosis Narrative");
  /** Gambar dibuat DICOM Router, jadi tidak tercatat sebagai langkah di sini. */
  const images = linksTo(
    "ImagingStudy",
    form.radiologies.filter((row) => row.result).map((row) => row.imagingStudyId)
  );
  const withImages = (parts: Part[]) =>
    parts.map((row) => ({ ...row, entry: [...(row.entry ?? []), ...images] }));

  const section = [
    ...(emergency
      ? part(
          "Asesmen Awal IGD",
          loinc("97667-0", "Emergency medicine Emergency department Initial evaluation note"),
          "triage",
          "screening"
        )
      : []),
    ...part(
      "Skrining",
      kemkes("TK000129", "Skrining"),
      ...(emergency ? [] : (["screening"] as const)),
      "screeningTool"
    ),
    ...group(
      "Anamnesis",
      kemkes("TK000003", "Anamnesis"),
      part(
        "Keluhan Utama",
        loinc("10154-3", "Chief complaint Narrative - Reported"),
        "chiefComplaint"
      ),
      part(
        "Keluhan Penyerta",
        loinc("11450-4", "Problem list - Reported"),
        "accompanyingComplaint"
      ),
      part(
        "Riwayat Penyakit Pribadi Terdahulu",
        loinc("11348-0", "History of Past illness Narrative"),
        "pastIllness"
      ),
      part(
        "Riwayat Penyakit Pribadi Sekarang",
        loinc("10164-2", "History of Present illness Narrative"),
        "presentIllness"
      ),
      part(
        "Riwayat Penyakit Keluarga",
        loinc("10157-6", "History of family member diseases Narrative"),
        "familyHistory"
      ),
      part(
        "Riwayat Alergi",
        loinc("48765-2", "Allergies and adverse reactions Document"),
        "allergy"
      ),
      part(
        "Riwayat Pengobatan",
        loinc("10160-0", "History of Medication use Narrative"),
        "medicationHistory"
      )
    ),
    ...group(
      "Pemeriksaan Fisik",
      kemkes("TK000007", "Pemeriksaan Fisik"),
      part("Tanda Vital", loinc("8716-3", "Vital signs"), "vitalSigns"),
      part(
        "Pemeriksaan Fisik Head to Toe",
        loinc("10187-3", "Review of systems Narrative - Reported"),
        "headToToe"
      )
    ),
    ...(form.visitType === "ranap"
      ? group(
          "Pemeriksaan Fungsional",
          functional,
          part("Status Psikologis", null, "psychological"),
          part("Skor ADL", null, "dailyLiving")
        )
      : part("Pemeriksaan Fungsional", functional, "psychological")),
    ...part("Perencanaan Perawatan", loinc("18776-5", "Plan of care note"), "carePlan"),
    ...group(
      "Pemeriksaan Penunjang",
      kemkes("TK000009", "Hasil Pemeriksaan Penunjang"),
      part("Hasil Pemeriksaan Laboratorium", loinc("11502-2", "Laboratory report"), "laboratory"),
      withImages(
        part(
          "Hasil Pemeriksaan Radiologi",
          loinc("18782-3", "Radiology Study observation (narrative)"),
          "radiology"
        )
      )
    ),
    ...group(
      "Diagnosis",
      kemkes("TK000004", "Diagnosis"),
      ...(emergency
        ? [
            part(
              "Diagnosis Awal",
              loinc("42347-5", "Admission diagnosis (narrative)"),
              "diagnosis"
            ),
            part("Diagnosis Akhir", finalDiagnosis, "rationale", "risk"),
          ]
        : [part("Diagnosis Akhir", finalDiagnosis, "rationale", "diagnosis", "risk")])
    ),
    ...part("Tindakan/Prosedur Medis", kemkes("TK000005", "Tindakan/Prosedur Medis"), "procedure"),
    ...group(
      "Farmasi",
      kemkes("TK000013", "Obat"),
      part(
        "Obat Saat Kunjungan",
        loinc("42346-7", "Medications on admission (narrative)"),
        "visitMedication"
      ),
      part("Obat Pulang", loinc("75311-1", "Discharge medications Narrative"), "homeMedication")
    ),
    ...group(
      "Diet",
      null,
      part("Rekomendasi Diet", loinc("42344-2", "Discharge diet (narrative)"), "diet")
    ),
    ...part("Edukasi", loinc("34895-3", "Education note"), "education"),
    ...part(
      "Kondisi Saat Meninggalkan Rumah Sakit",
      loinc("10184-0", "Hospital discharge physical findings Narrative"),
      "dischargeState"
    ),
    ...part(
      "Rencana Tindak Lanjut",
      loinc("8653-8", "Hospital Discharge instructions"),
      "followUp"
    ),
    ...(form.hospitalCourse
      ? [
          {
            title: "Perjalanan Kunjungan Pasien",
            code: loinc("8648-8", "Hospital course Narrative"),
            text: narrative(form.hospitalCourse, "additional"),
          },
        ]
      : []),
  ];

  await post(
    "Resume medis",
    "Composition",
    () => ({
      resourceType: "Composition" as const,
      identifier: officialNumber(
        `composition/${identity.organizationId}`,
        `${identity.registrationNumber}-RM`
      ),
      status: "final" as const,
      type: loinc(typeCode, typeDisplay),
      category: [loinc("LP173421-1", "Report")],
      subject,
      encounter,
      date: resultAt,
      author: [practitioner],
      title,
      custodian: organization,
      section,
    }),
    (payload) => client.composition.create(payload)
  );
}
