import {
  COMPOUND_TYPES,
  FALL_SCALES,
  NIPS_ITEMS,
  PAIN_SCALES,
} from "../../../requests/simulator/clinicalTerms";
import type { VisitForm } from "../../../requests/simulator/visitRequest";
import { ingredientsOf, usedProduct } from "./medicationParts";
import { ICD9, KFA, parseNumber, parsePositive, SNOMED, type Checker } from "./rowRules";
import { hasSurgery } from "./surgeryFlow";
import { nipsAnswers } from "./screeningFlow";
import { ICD10_PATTERN } from "./visitRules";

export const KFA_PRODUCT = {
  pattern: /^93\d{6}$/,
  label: "KFA produk (diawali 93) untuk obat yang diserahkan",
};
const KFA_SUBSTANCE = { pattern: /^91\d{6}$/, label: "KFA zat aktif (8 angka, diawali 91)" };
const DIAGNOSIS = { pattern: ICD10_PATTERN, label: "ICD-10 (mis. T81.0)" };
const MORSE_MAX = 125;
const HUMPTY_MAX = 23;
const FALL_MAX = { morse: MORSE_MAX, "humpty-dumpty": HUMPTY_MAX, edmonson: null };

export function inspectScreening(form: VisitForm, { error, warning }: Checker) {
  const { pain, painScale, painScore, fallScale, fallScore } = form;
  const details = [painScale, painScore, form.painLocation, form.painCause, form.painDuration];
  if (pain !== "yes") {
    if (details.some(Boolean)) {
      const message = "Rincian nyeri tidak dikirim karena isian Nyeri bukan Ya.";
      warning("pain", message);
    }
  } else if (!painScale) {
    warning("painScale", "Pasien nyeri tetapi skalanya belum dipilih.");
  } else if (painScale === "nips") {
    const total = Object.keys(NIPS_ITEMS).length;
    if (nipsAnswers(form).length < total) {
      error("painScale", "NIPS harus dijawab lengkap: enam penilaian.");
    }
  } else {
    const value = parseNumber(painScore);
    const { max } = PAIN_SCALES[painScale];
    if (value === null || !Number.isInteger(value) || value < 0 || value > max) {
      error("painScore", `Skor nyeri harus angka bulat 0 sampai ${max}.`);
    } else if (painScale === "wong-baker" && value % 2 !== 0) {
      error("painScore", "Skor Wong-Baker hanya 0, 2, 4, 6, 8, atau 10.");
    }
  }
  if (pain === "yes" && form.painDuration && parsePositive(form.painDuration) === null) {
    error("painDuration", "Durasi nyeri harus angka lebih dari 0.");
  }

  if (!fallScale) {
    if (fallScore) warning("fallScale", "Skor risiko jatuh tidak dikirim: skalanya belum dipilih.");
    return;
  }
  const { min } = FALL_SCALES[fallScale];
  const max = FALL_MAX[fallScale];
  const value = parseNumber(fallScore);
  if (value === null || value < min || (max !== null && value > max)) {
    const range = max === null ? `minimal ${min}` : `${min} sampai ${max}`;
    error("fallScore", `Skor risiko jatuh untuk skala ini harus angka ${range}.`);
  }
}

type Dosing = Pick<
  VisitForm["prescriptions"][number],
  "dose" | "frequency" | "days" | "quantity" | "instruction" | "route"
>;

/**
 * Jumlah wajib. Dosis, kali per hari, dan lama boleh kosong bila aturan pakainya ditulis sebagai
 * teks ("bila perlu"), atau bila aturan pakainya kosong sama sekali: panduan tidak mewajibkannya.
 * Yang ditolak adalah angka yang terisi sebagian, karena bisa salah arti.
 */
export function inspectDosing(
  { error, warning }: Checker,
  field: "prescriptions" | "compounds",
  where: string,
  row: Dosing
) {
  const unwritten = !row.dose && !row.frequency && !row.days && !row.instruction;
  const asText: string[] = [];
  for (const [key, label, integer] of [
    ["dose", "dosis", false],
    ["frequency", "kali per hari", true],
    ["days", "lama hari", true],
    ["quantity", "jumlah", false],
  ] as const) {
    if (!row[key] && key !== "quantity" && (row.instruction || unwritten)) {
      asText.push(label);
      continue;
    }
    const value = parsePositive(row[key]);
    if (value === null || (integer && !Number.isInteger(value))) {
      error(field, `${where}: ${label} harus ${integer ? "angka bulat" : "angka"} lebih dari 0.`);
    }
  }
  if (!row.route) warning(field, `${where}: cara pemberian belum dipilih, jadi tidak dikirim.`);
  if (unwritten) {
    warning(field, `${where}: aturan pakai kosong, jadi hanya obat dan jumlahnya yang dikirim.`);
  } else if (asText.length) {
    const message = `${asText.join(", ")} kosong, jadi hanya aturan pakainya yang dikirim.`;
    warning(field, `${where}: ${message}`);
  }
}

export function inspectCompounds(form: VisitForm, checker: Checker) {
  const { error, inspectRow, rejectDuplicates } = checker;
  const names = form.compounds.map((row) => row.name);
  rejectDuplicates("compounds", "Nama racikan", names);
  form.compounds.forEach((row, index) => {
    const where = `Racikan baris ${index + 1}`;
    if (!row.name) error("compounds", `${where}: nama belum diisi.`);
    else if (ingredientsOf(form, row).length === 0) {
      error("compounds", `${where}: bahannya belum diisi.`);
    }
    inspectDosing(checker, "compounds", where, row);
  });
  form.compoundIngredients.forEach((row, index) => {
    const where = `Bahan racikan baris ${index + 1}`;
    const compound = form.compounds.find((item) => item.name && item.name === row.compoundName);
    if (!compound) {
      error("compoundIngredients", `${where}: racikannya tidak ada di daftar racikan.`);
      return;
    }
    const system = compound.type === "SD" ? KFA_SUBSTANCE : KFA;
    inspectRow("compoundIngredients", "Bahan racikan", row, index, system);
    if (parsePositive(row.amount) === null) {
      error("compoundIngredients", `${where}: takaran harus angka lebih dari 0.`);
    }
    if (!compound.dispensed) return;
    const product = usedProduct(compound.type, row);
    if (!product.code) {
      const { prefix } = COMPOUND_TYPES.SD;
      const message = `resep d.t.d. memakai zat aktif (${prefix}), jadi produk yang dipakai (93) wajib diisi untuk penyerahan.`;
      error("compoundIngredients", `${where}: ${message}`);
      return;
    }
    inspectRow("compoundIngredients", "Produk racikan", product, index, KFA_PRODUCT);
    if (parsePositive(product.amount) === null) {
      error("compoundIngredients", `${where}: jumlah produk harus angka lebih dari 0.`);
    }
  });
}

export function inspectDiet(form: VisitForm, { error, warning, inspectRow }: Checker) {
  form.dietItems.forEach((row, index) => {
    inspectRow("dietItems", "Diet", row, index, SNOMED);
    if (row.type !== "nutrient") return;
    if (parsePositive(row.amount) === null || !row.unit) {
      const message = "zat gizi harus punya jumlah dan satuan UCUM (mis. g atau kcal).";
      error("dietItems", `Diet baris ${index + 1}: ${message}`);
    }
  });
  if (form.dietInstruction && !form.dietItems.some((row) => row.type === "type")) {
    warning("dietItems", "Jenis diet (kode SNOMED CT) belum diisi, hanya anjurannya yang dikirim.");
  }
}

export function inspectSurgery(form: VisitForm, checker: Checker) {
  if (!hasSurgery(form)) return;
  const { error, warning, inspectRow, inspectSequence, rejectFuture } = checker;
  if (!form.surgeryStartedAt) error("surgeryStartedAt", "Jam mulai operasi belum diisi.");
  if (!form.surgeryEndedAt) error("surgeryEndedAt", "Jam selesai operasi belum diisi.");
  inspectSequence("surgeryStartedAt", "Operasi", [
    ["jam mulai dilayani", form.inProgressAt],
    ["jam mulai operasi", form.surgeryStartedAt],
    ["jam selesai operasi", form.surgeryEndedAt],
    ["jam pulang", form.status === "finished" ? form.finishedAt : ""],
  ]);
  rejectFuture("surgeryEndedAt", "Operasi", [
    ["jam mulai operasi", form.surgeryStartedAt],
    ["jam selesai operasi", form.surgeryEndedAt],
  ]);
  if (!form.surgeryName) error("surgeryName", "Nama operasi belum diisi.");
  if (!form.surgeryCode) {
    const message =
      "Kode ICD-9-CM operasi kosong. Laporan tetap dikirim, tetapi tanpa Procedure operasinya.";
    warning("surgeryCode", message);
  } else if (!ICD9.pattern.test(form.surgeryCode)) {
    error("surgeryCode", `"${form.surgeryCode}" bukan kode ${ICD9.label}.`);
  }
  if (!form.surgeryDescription) warning("surgeryDescription", "Uraian operasi belum diisi.");
  form.surgeryConditions.forEach((row, index) =>
    inspectRow("surgeryConditions", "Komplikasi atau temuan", row, index, DIAGNOSIS)
  );
}
