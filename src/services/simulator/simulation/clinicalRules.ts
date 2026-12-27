import { REVIEW_QUESTIONS } from "../../../requests/simulator/clinicalTerms";
import type { Problem, VisitForm } from "../../../requests/simulator/visitRequest";
import { parseWallClock } from "../../../utils/wallClock";
import { inspectAssessment, inspectOnset, inspectProcedures, isDate } from "./assessmentRules";
import {
  createChecker,
  KFA,
  KFA_DEVICE,
  LOINC,
  parseNumber,
  parsePositive,
  SNOMED,
  type Checker,
} from "./rowRules";
import { hasSurgery } from "./surgeryFlow";
import {
  inspectCompounds,
  inspectDiet,
  inspectDosing,
  inspectScreening,
  inspectSurgery,
  KFA_PRODUCT,
} from "./treatmentRules";

/** Bahan kontras di KFA memakai kode zat aktif (91) atau obatnya (92, 93). */
const KFA_CONTRAST = { pattern: /^9[123]\d{6}$/, label: "KFA (8 angka, diawali 91, 92, atau 93)" };
/** Hasil angka yang memang tanpa satuan: berat jenis urine. Dikirim sebagai teks. */
const UNITLESS_RESULTS = ["5811-5"];
/** Modalitas yang memakai sinar-X. */
const IONIZING = ["CR", "DX", "CT", "MG", "PX"];
const PREGNANT = "77386006";

/** Batas wajar; di luar ini biasanya salah ketik atau salah satuan. */
const VITALS = [
  ["heartRate", "Denyut nadi", 20, 300],
  ["respiratoryRate", "Pernapasan", 4, 100],
  ["systolic", "Sistolik", 40, 300],
  ["diastolic", "Diastolik", 20, 200],
  ["temperature", "Suhu tubuh", 25, 45],
  ["height", "Tinggi badan", 20, 250],
  ["weight", "Berat badan", 0.3, 400],
  ["bodySurfaceArea", "Luas permukaan tubuh", 0.05, 4],
] as const;

/** Kode jawaban lab: LOINC answer list atau SNOMED CT. */
const ANSWER_CODE = /^(LA\d+-\d|\d{6,18})$/;

const CARE_FIELDS = [
  "nortonScore",
  "psychological",
  "adlScore",
  "illnessCourse",
  "goal",
  "dailyConditions",
  "complaints",
  "histories",
  "allergies",
  "medicationHistories",
  "examFindings",
  "labOrders",
  "labResults",
  "radiologies",
  "procedures",
  "prescriptions",
  "compounds",
  "administrations",
  "devices",
  "dietItems",
  "dietInstruction",
  "pain",
  "fallScale",
  "carePlan",
  "medicalInstruction",
  "pregnancy",
  "radiologyFasting",
  "contrastAllergy",
] as const;
const DISCHARGE_FIELDS = [
  "prognosis",
  "dischargeCondition",
  "dischargeCriteria",
  "dischargePlan",
  "followUp",
  "hospitalCourse",
  "clinicalRationale",
  "riskType",
  "prognosisSummary",
] as const;

/** Jam satu kejadian per kunjungan: di antara jam datang dan jam selesai. Kosong berarti bawaan. */
function inspectEventTimes(form: VisitForm, { inspectSequence, rejectFuture }: Checker) {
  const start = form.arrivedAt || form.inProgressAt;
  const finish = form.status === "finished" ? form.finishedAt : "";
  for (const [field, label, after] of [
    ["anamnesisAt", "Anamnesis", ""],
    ["physicalExamAt", "Pemeriksaan fisik", ""],
    ["diagnosedAt", "Diagnosis", form.anamnesisAt],
    ["dietOrderedAt", "Diet", ""],
  ] as const) {
    inspectSequence(field, label, [
      ["jam datang", start],
      ["jam anamnesis", after],
      ["jamnya", form[field]],
      ["jam selesai kunjungan", form[field] && finish],
    ]);
    rejectFuture(field, label, [["jamnya", form[field]]]);
  }
}

/** Permintaan sebelum datang wajar untuk rawat inap, karena sering ditulis saat masih di IGD. */
function noteEarlyOrder(
  field: keyof VisitForm,
  where: string,
  form: VisitForm,
  orderedAt: string,
  { warning }: Checker
) {
  const start = form.arrivedAt || form.inProgressAt;
  if (!orderedAt || !start || orderedAt >= start) return;
  const message = "ditulis sebelum pasien datang. Pastikan bukan milik kunjungan sebelumnya.";
  warning(field, `${where}: ${message}`);
}

/** Ditulis → disiapkan → diserahkan. Penyerahan boleh setelah kunjungan selesai. */
export function inspectHandover(
  field: "prescriptions" | "compounds" | "devices",
  where: string,
  form: VisitForm,
  row: { orderedAt: string; preparedAt: string; handedOverAt: string },
  checker: Checker
) {
  const { inspectSequence, rejectFuture } = checker;
  const times = [
    ["jam permintaan", row.orderedAt],
    ["jam disiapkan", row.preparedAt],
    ["jam diserahkan", row.handedOverAt],
  ] as const;
  inspectSequence(field, where, [...times]);
  noteEarlyOrder(field, where, form, row.orderedAt, checker);
  rejectFuture(field, where, [...times]);
}

/** Data klinis: anamnesis sampai pulang. Bagian yang kosong tidak diperiksa. */
export function inspectClinical(form: VisitForm): Problem[] {
  const problems: Problem[] = [];
  const checker = createChecker(problems);
  const { error, warning, inspectRow, inspectSequence, rejectDuplicates, rejectFuture } = checker;

  inspectStage();
  inspectEventTimes(form, checker);
  inspectAnamnesis();
  inspectExam();
  inspectScreening(form, checker);
  inspectLaboratory();
  inspectRadiology();
  inspectAssessment(form, checker);
  inspectProcedures(form, checker);
  inspectSurgery(form, checker);
  inspectPharmacy();
  inspectDiet(form, checker);
  form.devices.forEach((row, index) => {
    inspectRow("devices", "Alkes", row, index, KFA_DEVICE);
    if (parsePositive(row.quantity) === null) {
      error("devices", `Alkes baris ${index + 1}: jumlah harus angka lebih dari 0.`);
    }
    inspectHandover("devices", `Alkes baris ${index + 1}`, form, row, checker);
    const use = [
      ["jam permintaan", row.orderedAt],
      ["mulai dipakai", row.usedFrom],
      ["selesai dipakai", row.usedUntil],
    ] as const;
    inspectSequence("devices", `Alkes baris ${index + 1}`, [...use]);
    rejectFuture("devices", `Alkes baris ${index + 1}`, use.slice(1));
    if (row.usedUntil && !row.usedFrom) {
      error("devices", `Alkes baris ${index + 1}: jam mulai dipakai belum diisi.`);
    }
  });
  inspectFollowUp();
  return problems;

  function inspectStage() {
    const hasCare =
      CARE_FIELDS.some((field) => form[field].length > 0) ||
      form.consciousness !== "" ||
      // Pertanyaan skrining selalu ada di form, terjawab atau tidak.
      form.screeningAnswers.some((row) => row.answer) ||
      hasSurgery(form) ||
      VITALS.some(([field]) => form[field] !== "");
    const hasDischarge =
      form.educations.length > 0 || DISCHARGE_FIELDS.some((field) => form[field] !== "");
    if (form.status === "arrived" && hasCare) {
      warning(
        "status",
        "Data klinis belum ikut dikirim karena Status masih Datang. Ubah Status menjadi Dilayani."
      );
    }
    if (form.status !== "finished" && hasDischarge) {
      warning("status", "Data pulang baru dikirim setelah status kunjungan Selesai.");
    }
    if (
      form.status === "in-progress" &&
      [...form.prescriptions, ...form.compounds].some((row) => row.dispensed)
    ) {
      warning("prescriptions", "Penyerahan obat baru dikirim setelah status kunjungan Selesai.");
    }
    if (form.status === "in-progress" && form.devices.some((row) => row.dispensed || row.usage)) {
      warning(
        "devices",
        "Penyerahan dan pemakaian alkes baru dikirim setelah status kunjungan Selesai."
      );
    }
  }

  function inspectAnamnesis() {
    const chief = form.complaints.filter((row) => row.type === "chief").length;
    if (chief > 1) error("complaints", "Keluhan utama hanya boleh satu.");
    if (chief === 0 && form.status === "finished") {
      warning(
        "complaints",
        "Keluhan utama belum diisi. Panduan mewajibkannya saat kunjungan selesai."
      );
    }
    form.complaints.forEach((row, i) => {
      inspectRow("complaints", "Keluhan", row, i, SNOMED);
      inspectOnset(checker, "complaints", `Keluhan baris ${i + 1}: jam mulai`, row.onsetAt);
    });
    form.histories.forEach((row, i) => {
      const where = `Riwayat penyakit baris ${i + 1}`;
      inspectRow("histories", "Riwayat penyakit", row, i, SNOMED);
      inspectOnset(checker, "histories", `${where}: jam mulai`, row.onsetAt);
      if (row.type === "family" && row.onsetAt) {
        const message = "jam mulai hanya dikirim untuk penyakit pribadi.";
        warning("histories", `${where}: ${message}`);
      }
    });
    form.allergies.forEach((row, i) =>
      inspectRow("allergies", "Alergi", row, i, usesKfa(row.category) ? KFA : SNOMED)
    );
    form.medicationHistories.forEach((row, i) => {
      const where = `Riwayat pengobatan baris ${i + 1}: jam minum`;
      inspectRow("medicationHistories", "Riwayat pengobatan", row, i, KFA);
      inspectOnset(checker, "medicationHistories", where, row.takenAt);
    });
  }

  function inspectExam() {
    for (const [field, label, min, max] of VITALS) {
      if (!form[field]) continue;
      const value = parsePositive(form[field]);
      if (value === null) error(field, `${label}: "${form[field]}" bukan angka.`);
      else if (value < min || value > max) {
        warning(field, `${label} ${value} di luar batas wajar (${min} sampai ${max}).`);
      }
    }
    if (Boolean(form.systolic) !== Boolean(form.diastolic)) {
      error("systolic", "Tekanan darah harus berisi sistolik dan diastolik.");
    } else if (Number(form.systolic) <= Number(form.diastolic) && form.systolic) {
      error("systolic", "Sistolik harus lebih besar dari diastolik.");
    }
    form.examFindings.forEach((row, index) => {
      if (!row.finding) error("examFindings", `Head to toe baris ${index + 1}: hasil belum diisi.`);
    });
    rejectDuplicates(
      "examFindings",
      "Bagian tubuh",
      form.examFindings.map((row) => row.site)
    );
  }

  function inspectLaboratory() {
    const orders = form.labOrders.map((row) => row.code);
    rejectDuplicates("labOrders", "Permintaan laboratorium", orders);
    form.labOrders.forEach((row, index) => {
      inspectRow("labOrders", "Permintaan laboratorium", row, index, LOINC);
      if (row.code && !form.labResults.some((result) => result.orderCode === row.code)) {
        const note = row.conclusion ? "Kesimpulan tidak ikut dikirim. " : "";
        warning(
          "labOrders",
          `Permintaan ${row.code} belum punya hasil. ${note}Hanya permintaan dan spesimennya yang dikirim.`
        );
      }
    });
    form.labOrders.forEach((row, index) => {
      const where = `Permintaan laboratorium baris ${index + 1}`;
      if (row.volume && parsePositive(row.volume) === null) {
        error("labOrders", `${where}: volume harus angka lebih dari 0.`);
      }
      inspectSequence("labOrders", where, [
        ["jam datang", form.arrivedAt],
        ["jam permintaan", row.orderedAt],
        ["jam ambil spesimen", row.collectedAt],
        ["jam fiksasi", row.fixedAt],
        ["jam kirim spesimen", row.transportedAt],
        ["jam terima di lab", row.receivedAt],
        ["jam selesai", form.status === "finished" ? form.finishedAt : ""],
      ]);
      // Pengolahan dan hasil boleh selesai setelah pasien pulang.
      inspectSequence("labOrders", where, [
        ["jam terima di lab", row.receivedAt || row.collectedAt || row.orderedAt],
        ["jam olah spesimen", row.processedAt],
        ["jam hasil keluar", row.resultedAt],
        ["jam hasil diterima", row.resultReceivedAt],
      ]);
      if (row.resultReceivedAt && !row.resultedAt) {
        error("labOrders", `${where}: jam hasil keluar belum diisi.`);
      }
      rejectFuture("labOrders", where, [
        ["jam permintaan", row.orderedAt],
        ["jam ambil spesimen", row.collectedAt],
        ["jam fiksasi", row.fixedAt],
        ["jam kirim spesimen", row.transportedAt],
        ["jam terima di lab", row.receivedAt],
        ["jam olah spesimen", row.processedAt],
        ["jam hasil keluar", row.resultedAt],
        ["jam hasil diterima", row.resultReceivedAt],
      ]);
    });
    const fasting = form.labOrders.find((row) => row.fasting === "F");
    if (fasting) {
      if (!form.fastingStartedAt) {
        warning("fastingStartedAt", "Jam mulai puasa belum diisi, jadi lama puasa tidak tercatat.");
      }
      inspectSequence("fastingStartedAt", "Puasa laboratorium", [
        ["jam mulai puasa", form.fastingStartedAt],
        ["jam ambil spesimen", fasting.collectedAt || fasting.orderedAt || form.inProgressAt],
      ]);
    } else if (form.fastingStartedAt) {
      warning(
        "fastingStartedAt",
        "Jam puasa tidak dikirim: tidak ada permintaan lab yang berpuasa."
      );
    }
    form.labResults.forEach((row, index) => {
      inspectRow("labResults", "Hasil laboratorium", row, index, LOINC);
      const where = `Hasil laboratorium baris ${index + 1}`;
      if (!row.orderCode || !orders.includes(row.orderCode)) {
        error("labResults", `${where}: kode permintaan tidak ada di daftar permintaan.`);
      }
      if (!row.value) error("labResults", `${where}: nilai belum diisi.`);
      if (row.valueCode && !ANSWER_CODE.test(row.valueCode)) {
        const message = `kode nilai "${row.valueCode}" bukan LOINC (LA...) atau SNOMED CT.`;
        error("labResults", `${where}: ${message}`);
      }
      if (
        !row.valueCode &&
        parseNumber(row.value) !== null &&
        !row.unit &&
        !UNITLESS_RESULTS.includes(row.code)
      ) {
        error("labResults", `${where}: nilai angka harus punya satuan UCUM (mis. g/dL).`);
      }
      const [low, high] = [parseNumber(row.low), parseNumber(row.high)];
      if ((row.low && low === null) || (row.high && high === null)) {
        error("labResults", `${where}: nilai rujukan harus angka.`);
      } else if (low !== null && high !== null && low > high) {
        error("labResults", `${where}: nilai rujukan bawah lebih besar dari atas.`);
      }
    });
  }

  function inspectRadiology() {
    const { radiologies, pregnancy, contrastAllergy } = form;
    if (radiologies.length === 0 && (pregnancy || form.radiologyFasting || contrastAllergy)) {
      warning("radiologies", "Pemeriksaan awal radiologi tidak dikirim: belum ada permintaannya.");
    }
    if (contrastAllergy) {
      const row = { code: form.contrastAllergyCode, name: form.contrastAllergyName };
      inspectRow("contrastAllergyCode", "Alergi kontras", row, 0, KFA_CONTRAST);
    }
    if (form.radiologyFasting === "F") {
      if (!form.radiologyFastingStartedAt) {
        warning("radiologyFastingStartedAt", "Jam mulai puasa radiologi belum diisi.");
      }
      inspectSequence("radiologyFastingStartedAt", "Puasa radiologi", [
        ["jam mulai puasa", form.radiologyFastingStartedAt],
        ["jam dilayani", form.inProgressAt],
      ]);
    }
    radiologies.forEach((row, index) => {
      const where = `Radiologi baris ${index + 1}`;
      inspectRow("radiologies", "Radiologi", row, index, LOINC);
      if (row.scheduledAt && !parseWallClock(row.scheduledAt)) {
        error("radiologies", `${where}: jadwal tidak valid. Gunakan format YYYY-MM-DD HH:mm.`);
      }
      inspectSequence("radiologies", where, [
        ["jam permintaan", row.orderedAt],
        ["jadwal", row.scheduledAt],
        ["jam hasil", row.resultedAt],
      ]);
      noteEarlyOrder("radiologies", where, form, row.orderedAt, checker);
      // Jadwal pemeriksaan boleh di masa depan selama belum ada hasilnya.
      rejectFuture("radiologies", where, [
        ["jam permintaan", row.orderedAt],
        ["jam hasil", row.resultedAt],
        ...(row.result ? ([["jam periksa", row.scheduledAt]] as const) : []),
      ]);
      if (!row.aeTitle) {
        warning("radiologies", `${where}: AE title alat kosong, jadi router tidak tahu tujuannya.`);
      }
      if (row.contrastCode || row.contrastName) {
        const contrast = { code: row.contrastCode, name: row.contrastName };
        inspectRow("radiologies", "Bahan kontras radiologi", contrast, index, KFA_CONTRAST);
        if (contrastAllergy === "active") {
          warning("radiologies", `${where}: memakai kontras, padahal pasien alergi kontras.`);
        }
      }
      if (pregnancy === PREGNANT && IONIZING.includes(row.modality)) {
        warning("radiologies", `${where}: pasien hamil dan ${row.modality} memakai sinar-X.`);
      }
      if (!row.result) {
        const note = row.conclusion ? "Kesimpulan tidak ikut dikirim. " : "";
        warning(
          "radiologies",
          `${where}: hasil bacaan kosong. ${note}Hanya permintaannya yang dikirim.`
        );
      } else if (!row.imagingStudyId) {
        warning(
          "radiologies",
          `${where}: ID ImagingStudy kosong. Panduan mewajibkannya pada laporan; pakai Uji PACS.`
        );
      }
    });
  }

  function inspectPharmacy() {
    if (form.prescriptions.length + form.compounds.length > 0) {
      const answered = form.prescriptionReview.filter((row) => row.answer);
      const questions = new Set(answered.map((row) => row.question));
      if (questions.size === 0) {
        warning("prescriptionReview", "Pengkajian resep belum diisi, jadi tidak dikirim.");
      } else if (questions.size < REVIEW_QUESTIONS.length) {
        const missing = REVIEW_QUESTIONS.filter((question) => !questions.has(question));
        error("prescriptionReview", `Pengkajian resep belum dijawab: ${missing.join(", ")}.`);
      }
    }
    const written = [...form.prescriptions, ...form.compounds]
      .map((row) => row.orderedAt)
      .filter(Boolean)
      .sort();
    const review = [
      ["jam resep pertama ditulis", written[0] ?? ""],
      ["jam pengkajian", form.prescriptionReviewedAt],
    ] as const;
    inspectSequence("prescriptionReviewedAt", "Pengkajian resep", [...review]);
    rejectFuture("prescriptionReviewedAt", "Pengkajian resep", review.slice(1));
    form.compounds.forEach((row, index) =>
      inspectHandover("compounds", `Racikan baris ${index + 1}`, form, row, checker)
    );
    form.administrations.forEach((row, index) => {
      const where = `Pemberian obat baris ${index + 1}`;
      if (!form.prescriptions.some((item) => item.code === row.prescriptionCode)) {
        error("administrations", `${where}: obatnya tidak ada di daftar resep.`);
      }
      if (!row.startedAt) error("administrations", `${where}: jam mulai belum diisi.`);
      if (parsePositive(row.dose) === null) {
        error("administrations", `${where}: dosis harus angka lebih dari 0.`);
      }
      rejectFuture("administrations", where, [
        ["jam mulai", row.startedAt],
        ["jam selesai pemberian", row.endedAt],
      ]);
      inspectSequence("administrations", where, [
        ["jam dilayani", form.inProgressAt],
        ["jam mulai", row.startedAt],
        ["jam selesai pemberian", row.endedAt],
        ["jam pulang", form.status === "finished" ? form.finishedAt : ""],
      ]);
    });
    form.prescriptions.forEach((row, index) => {
      inspectRow("prescriptions", "Resep", row, index, row.dispensed ? KFA_PRODUCT : KFA);
      const where = `Resep baris ${index + 1}`;
      if (!row.unit) error("prescriptions", `${where}: satuan belum dipilih.`);
      inspectDosing(checker, "prescriptions", where, row);
      inspectHandover("prescriptions", where, form, row, checker);
      if (row.expirationDate && !isDate(row.expirationDate)) {
        const message = "tanggal kedaluwarsa belum benar. Gunakan format YYYY-MM-DD.";
        error("prescriptions", `${where}: ${message}`);
      }
      if (row.when && !row.frequency) {
        const message = "waktu minum tidak dikirim karena kali per hari kosong.";
        warning("prescriptions", `${where}: ${message}`);
      }
      inspectSplit(row, where);
    });
    inspectCompounds(form, checker);
  }

  /** Obat kronis yang diserahkan dua kali. */
  function inspectSplit(row: VisitForm["prescriptions"][number], where: string) {
    if (!row.firstDays) return;
    const [first, total, quantity] = [row.firstDays, row.days, row.quantity].map(parsePositive);
    if (!first || !total || !Number.isInteger(first) || first >= total) {
      const message = "hari diserahkan dulu harus angka bulat yang lebih kecil dari lama hari.";
      error("prescriptions", `${where}: ${message}`);
    } else if (quantity && !Number.isInteger((quantity * first) / total)) {
      const message = `jumlah ${quantity} tidak bisa dibagi rata untuk ${first} dari ${total} hari.`;
      error("prescriptions", `${where}: ${message}`);
    }
    if (!row.dispensed) {
      const message = "hari diserahkan dulu tidak dipakai karena obatnya tidak diserahkan.";
      warning("prescriptions", `${where}: ${message}`);
    }
  }

  function inspectFollowUp() {
    if (form.ambulance && !form.followUp.startsWith("referral-")) {
      warning("ambulance", "Ambulans hanya dikirim untuk rujukan ke faskes lain.");
    }
    if ((form.admissionOrder || form.admissionNote) && form.followUp !== "737481003") {
      warning("admissionOrder", "Surat perintah hanya dikirim bila tindak lanjutnya rawat inap.");
    }
    if (!form.followUp) {
      if (form.followUpDate || form.followUpInstruction) {
        warning(
          "followUp",
          "Tindak lanjut belum dipilih, jadi tanggal dan instruksinya tidak dikirim."
        );
      }
      return;
    }
    if (!isDate(form.followUpDate)) {
      error("followUpDate", "Tanggal tindak lanjut belum benar. Gunakan format YYYY-MM-DD.");
    } else if (form.finishedAt && form.followUpDate < form.finishedAt.slice(0, 10)) {
      error("followUpDate", "Tanggal tindak lanjut lebih awal dari tanggal pulang.");
    }
  }
}

/** Hasil bacaan yang dikirim lewat Uji PACS. Tidak ada form kunjungan sebagai pembanding nama. */
export function inspectReportText({ result, conclusion }: { result: string; conclusion: string }) {
  const problems: Problem[] = [];
  if (!result) problems.push({ field: "result", level: "error", message: "Hasil bacaan kosong." });
  if (/\d{16}/.test(`${result} ${conclusion}`)) {
    const message = "Ada 16 angka berurutan, mungkin NIK. Hapus dulu.";
    problems.push({ field: "result", level: "error", message });
  }
  return problems;
}

/** Sebutan yang ikut tertulis di kolom nama pasien, bukan bagian dari namanya. */
const TITLES = ["pasien", "tuan", "nyonya", "nona", "anak", "bayi"];

/**
 * Identitas asli yang tertulis di isian bebas (mis. nama pasien di hasil radiologi). Kirim hanya
 * mengganti kolom identitas, jadi isian seperti ini harus dihentikan.
 */
export function inspectLeakedIdentity(form: VisitForm): Problem[] {
  const {
    registrationNumber,
    patientName,
    patientIhsNumber,
    doctorName,
    practitionerId,
    locationName: _locationName,
    locationId: _locationId,
    // Ruang tujuan juga diganti Location uji saat Kirim.
    moves: _moves,
    waitingLocationName: _waitingLocationName,
    waitingLocationId: _waitingLocationId,
    healthcareServiceId: _healthcareServiceId,
    doctors,
    ...content
  } = form;
  const written = normalize(collectText(content).join(" | "));
  const problems = (
    [
      ["patientName", "Nama pasien", patientName],
      ["patientIhsNumber", "Nomor IHS pasien", patientIhsNumber],
      ["registrationNumber", "Nomor registrasi", registrationNumber],
      ["doctorName", "Nama dokter", doctorName],
      ["practitionerId", "Nomor IHS dokter", practitionerId],
      ...doctors.flatMap((row) => [
        ["doctors", "Nama dokter lain", row.doctorName] as const,
        ["doctors", "Nomor IHS dokter lain", row.practitionerId] as const,
      ]),
    ] as const
  )
    .filter(([, , value]) => {
      const searched = normalize(value);
      return searched.trim().length >= 3 && written.includes(searched);
    })
    .map(([field, label]) => ({
      field,
      level: "error" as const,
      message: `${label} tertulis di isian lain. Hapus dulu supaya tidak ikut terkirim ke staging.`,
    }));
  // Catatan klinis sering menyebut pasien dengan sebagian namanya saja.
  const nameParts = normalize(patientName)
    .split(" ")
    .filter((part) => part.length >= 4 && !TITLES.includes(part));
  if (
    !problems.some(({ field }) => field === "patientName") &&
    nameParts.some((part) => written.includes(` ${part} `))
  ) {
    const message =
      "Sebagian nama pasien tertulis di isian lain. Hapus atau ganti kata itu sebelum dikirim.";
    problems.push({ field: "patientName", level: "error", message });
  }
  if (/\d{16}/.test(collectText(content).join(" | "))) {
    const message = "Ada 16 angka berurutan di isian bebas, mungkin NIK. Hapus dulu.";
    problems.push({ field: "patientIhsNumber", level: "error", message });
  }
  return problems;
}

export const usesKfa = (category: VisitForm["allergies"][number]["category"]) =>
  category === "medication" || category === "biologic";

function collectText(value: unknown): string[] {
  if (typeof value === "string") return [value];
  return value && typeof value === "object" ? Object.values(value).flatMap(collectText) : [];
}

/** Huruf kecil dengan pemisah tunggal, diapit spasi supaya yang dicocokkan kata utuh. */
function normalize(value: string): string {
  return ` ${value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()} `;
}
