import {
  EXAM_COMPONENTS,
  NUTRITION_GROUPS,
  OTHER_PSYCHOLOGICAL,
  PROCEDURE_EXAMS,
  SCREENING_QUESTIONNAIRES,
} from "../../../requests/simulator/assessmentTerms";
import type { VisitForm } from "../../../requests/simulator/visitRequest";
import { parseWallClock } from "../../../utils/wallClock";
import { screeningAnswers } from "./assessmentFlow";
import { ICD9, LOINC, parseNumber, parsePositive, SNOMED, type Checker } from "./rowRules";
import { EARLIEST } from "./visitRules";
import { hasSurgery } from "./surgeryFlow";

const NORTON = [5, 20] as const;
const PERCENT = [0, 100] as const;
/** Skor ringkas WHODAS 2.0 ditulis 0 sampai 100. */
const ADL = [0, 100] as const;

export function isDate(value: string): boolean {
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Skrining, pemeriksaan fungsional, tujuan perawatan, rasional klinis, dan risiko. */
export function inspectAssessment(form: VisitForm, checker: Checker) {
  const { error, warning, inspectRow } = checker;
  if (form.visitType === "igd") inspectScreeningTools();
  if (form.visitType === "ranap") inspectDailyConditions();
  inspectFunctional();
  inspectGoal();
  inspectRationale();

  function inspectRange(
    field: "nortonScore" | "adlScore" | "riskProbability" | "nutritionScore",
    label: string,
    [min, max]: readonly [number, number]
  ) {
    if (!form[field]) return;
    const value = parseNumber(form[field]);
    if (value === null || value < min || value > max) {
      error(field, `${label} harus angka ${min} sampai ${max}.`);
    }
  }

  function inspectScreeningTools() {
    const answers = screeningAnswers(form);
    const filled: string[] = [];
    for (const [group, { label, questions }] of Object.entries(SCREENING_QUESTIONNAIRES)) {
      const keys = Object.keys(questions);
      const missing = keys.flatMap((key, index) => (answers.has(key) ? [] : [index + 1]));
      if (missing.length === keys.length) continue;
      if (missing.length) {
        error("screeningAnswers", `${label}: pertanyaan ${missing.join(", ")} belum dijawab.`);
      }
      filled.push(group);
    }
    const nutrition = NUTRITION_GROUPS.filter((group) => filled.includes(group));
    if (nutrition.length > 1) {
      const message = "Skrining gizi: isi satu kelompok saja (anak, dewasa, atau ibu hamil).";
      error("screeningAnswers", message);
    }
    inspectRange("nortonScore", "Skor Norton", NORTON);
    inspectRange("nutritionScore", "Skor skrining gizi", [0, 5]);
    if (nutrition.length === 0 && (form.nutritionScore || form.nutritionRisk)) {
      warning("nutritionScore", "Hasil gizi tidak dikirim: skrining gizinya belum dijawab.");
    } else if (form.nutritionRisk && !form.nutritionScore) {
      warning("nutritionRisk", "Hasil gizi tidak dikirim: skornya belum diisi.");
    }
    if (!form.weightLoss) return;
    if (parsePositive(form.weightLoss) === null) {
      error("weightLoss", "Penurunan berat badan harus angka lebih dari 0.");
    } else if (!answers.get("adult.1")) {
      const message = "Penurunan berat badan tidak dikirim: gizi dewasa pertanyaan 1 bukan Ya.";
      warning("weightLoss", message);
    }
  }

  function inspectFunctional() {
    if (form.visitType === "ranap") inspectRange("adlScore", "Skor ADL", ADL);
    if (form.psychological === OTHER_PSYCHOLOGICAL && !form.psychologicalNote) {
      warning("psychologicalNote", "Status psikologis Lainnya perlu keterangan.");
    } else if (form.psychologicalNote && form.psychological !== OTHER_PSYCHOLOGICAL) {
      const message = "Keterangan psikologis hanya dikirim untuk status Lainnya.";
      warning("psychologicalNote", message);
    }
  }

  function inspectGoal() {
    if (!form.goal && (form.goalTargets.length || form.goalAchievement)) {
      warning("goal", "Target dan perkembangan tidak dikirim: tujuan perawatan belum diisi.");
    }
    form.goalTargets.forEach((row, index) => {
      inspectRow("goalTargets", "Target perawatan", row, index, LOINC);
      if (row.dueDate && !isDate(row.dueDate)) {
        const where = `Target perawatan baris ${index + 1}`;
        error("goalTargets", `${where}: tanggal belum benar. Gunakan format YYYY-MM-DD.`);
      }
    });
  }

  function inspectDailyConditions() {
    form.dailyConditions.forEach((row, index) => {
      const where = `Kondisi harian baris ${index + 1}`;
      inspectRow("dailyConditions", "Kondisi harian", row, index, SNOMED);
      if (!row.onsetAt) error("dailyConditions", `${where}: jam muncul belum diisi.`);
      checker.inspectSequence("dailyConditions", where, [
        ["jam muncul", row.onsetAt],
        ["jam hilang", row.resolvedAt],
        ["jam pulang", form.status === "finished" ? form.finishedAt : ""],
      ]);
      checker.rejectFuture("dailyConditions", where, [
        ["jam muncul", row.onsetAt],
        ["jam hilang", row.resolvedAt],
      ]);
    });
  }

  function inspectRationale() {
    const { riskType, riskOutcomeCode: code, riskOutcomeName: name } = form;
    if (riskType) inspectRow("riskOutcomeCode", "Risiko", { code, name }, 0, SNOMED);
    else if (code || name || form.riskProbability || form.riskMitigation) {
      warning("riskType", "Penilaian risiko tidak dikirim: jenisnya belum dipilih.");
    }
    inspectRange("riskProbability", "Kemungkinan risiko", PERCENT);
  }
}

/** Tindakan, hasil EKG atau ekokardiografi, dan Laporan Tindakan. */
export function inspectProcedures(form: VisitForm, checker: Checker) {
  const { error, warning, inspectRow, inspectSequence, rejectDuplicates, rejectFuture } = checker;
  const { procedures, procedureResults, procedureReport, procedureReportCode } = form;
  procedures.forEach((row, index) => {
    const where = `Tindakan baris ${index + 1}`;
    inspectRow("procedures", "Tindakan", row, index, ICD9);
    inspectSequence("procedures", where, [
      ["jam permintaan", row.orderedAt],
      ["jam mulai", row.startedAt],
      ["jam selesai", row.endedAt],
      ["jam pulang", form.status === "finished" ? form.finishedAt : ""],
    ]);
    rejectFuture("procedures", where, [
      ["jam permintaan", row.orderedAt],
      ["jam mulai", row.startedAt],
      ["jam selesai", row.endedAt],
    ]);
    if (row.startedAt && form.inProgressAt && row.startedAt < form.inProgressAt) {
      error("procedures", `${where}: jam mulai lebih awal dari jam mulai dilayani.`);
    }
    if (row.endedAt && !row.startedAt) error("procedures", `${where}: jam mulai belum diisi.`);
    if (row.result && !row.exam) {
      const message = "kesimpulan tidak dikirim karena jenis hasilnya belum dipilih.";
      warning("procedures", `${where}: ${message}`);
    }
    const hasResult = procedureResults.some((result) => result.procedureCode === row.code);
    if (row.exam && !row.result && !hasResult) {
      error("procedures", `${where}: hasil ${PROCEDURE_EXAMS[row.exam].label} belum diisi.`);
    }
  });
  // Hasil dan laporan merujuk tindakan lewat kodenya, jadi kode ganda membuat rujukannya rancu.
  const linked = [procedureReportCode, ...procedureResults.map((row) => row.procedureCode)];
  rejectDuplicates(
    "procedures",
    "Tindakan yang punya hasil atau laporan",
    procedures.map((row) => row.code).filter((code) => linked.includes(code))
  );
  rejectDuplicates(
    "procedureResults",
    "Hasil tindakan",
    procedureResults.map((row) => `${row.procedureCode} ${EXAM_COMPONENTS[row.component].display}`)
  );
  procedureResults.forEach(({ procedureCode, component, value }, index) => {
    const where = `Hasil tindakan baris ${index + 1}`;
    const procedure = procedures.find((row) => row.code && row.code === procedureCode);
    const item = EXAM_COMPONENTS[component];
    if (!procedure) error("procedureResults", `${where}: tindakannya tidak ada di daftar.`);
    else if (procedure.exam !== item.exam) {
      const { label } = PROCEDURE_EXAMS[item.exam];
      const message = `penilaian ini untuk ${label}, tetapi jenis hasil tindakannya bukan ${label}.`;
      error("procedureResults", `${where}: ${message}`);
    }
    if ("unit" in item) {
      if (parsePositive(value) === null) {
        error("procedureResults", `${where}: nilai harus angka (${item.unit}).`);
      }
    } else if (value !== "yes" && value !== "no") {
      error("procedureResults", `${where}: nilai harus Ya atau Tidak.`);
    }
  });

  const hasReport = procedureReport.some((row) => row.text);
  if (!procedureReportCode) {
    if (hasReport) {
      const message = "Laporan tindakan tidak dikirim: tindakannya belum dipilih.";
      warning("procedureReportCode", message);
    }
  } else if (!procedures.some((row) => row.code === procedureReportCode)) {
    error("procedureReportCode", "Tindakan yang dilaporkan tidak ada di daftar tindakan.");
  } else if (procedureReportCode === form.surgeryCode && hasSurgery(form)) {
    const message =
      "Tindakan ini sudah punya Laporan Operasi, jadi Laporan Tindakan tidak dikirim.";
    warning("procedureReportCode", message);
  } else if (!hasReport) {
    warning("procedureReport", "Laporan tindakan belum punya isi.");
  }
}

/** Jam mulai gejala atau penyakit: boleh kosong, tetapi tidak boleh di masa depan. */
export function inspectOnset(
  { error, warning }: Checker,
  field: keyof VisitForm,
  where: string,
  value: string
) {
  if (!value) return;
  const time = parseWallClock(value);
  if (!time) error(field, `${where}: "${value}" tidak valid. Gunakan format YYYY-MM-DD HH:mm.`);
  else if (time > new Date()) error(field, `${where} ada di masa depan.`);
  else if (value < EARLIEST) {
    warning(
      field,
      `${where} sebelum 3 Juni 2014, batas terlama SATUSEHAT. Server bisa menolaknya.`
    );
  }
}
