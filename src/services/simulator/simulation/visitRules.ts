import type { Problem, VisitForm } from "../../../requests/simulator/visitRequest";
import { parseWallClock } from "../../../utils/wallClock";

export const ICD10_PATTERN = /^[A-Z]\d[0-9A-Z](\.[0-9A-Z]{1,4})?$/;
const ICD10_WITHOUT_DOT = /^[A-Z]\d[0-9A-Z][0-9A-Z]{1,4}$/;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** Panduan SATUSEHAT: tanggal yang dikirim tidak boleh sebelum 3 Juni 2014. */
export const EARLIEST = "2014-06-03";
const NIK = /^\d{16}$/;

const error = (field: string, message: string): Problem => ({ field, level: "error", message });
const warning = (field: string, message: string): Problem => ({ field, level: "warning", message });

/** Isi kunjungan: jam dan diagnosis. Berlaku untuk Periksa maupun Kirim ke Staging. */
export function inspectVisit(form: VisitForm, now = new Date()): Problem[] {
  return [
    ...inspectTimes(form, now),
    ...inspectTransfers(form, now),
    ...inspectCareSetting(form),
    ...inspectDiagnoses(form),
  ];
}

/** ID SATUSEHAT milik data asli. Tidak dipakai saat Kirim, karena identitasnya diganti data uji. */
export function inspectIdentity(form: VisitForm): Problem[] {
  const problems: Problem[] = [];
  for (const [field, label] of [
    ["patientIhsNumber", "Pasien"],
    ["practitionerId", "Dokter"],
  ] as const) {
    const value = form[field];
    if (!value) problems.push(error(field, `${label} belum punya nomor IHS.`));
    else if (NIK.test(value)) {
      problems.push(error(field, `${label}: isinya 16 angka. Itu NIK, bukan nomor IHS SATUSEHAT.`));
    } else if (!/^[A-Za-z0-9.-]+$/.test(value)) {
      problems.push(error(field, `${label}: nomor IHS berisi spasi atau tanda yang tidak boleh.`));
    }
  }
  if (!form.locationId) {
    problems.push(error("locationId", "Lokasi belum punya ID Location SATUSEHAT."));
  } else if (!UUID.test(form.locationId)) {
    problems.push(error("locationId", "ID Location SATUSEHAT harus berbentuk UUID."));
  }
  if (form.healthcareServiceId && !UUID.test(form.healthcareServiceId)) {
    problems.push(error("healthcareServiceId", "ID HealthcareService harus berbentuk UUID."));
  }
  if (form.visitType === "ranap" && (form.waitingLocationName || form.waitingLocationId)) {
    if (!UUID.test(form.waitingLocationId)) {
      const message = "ID Location tempat menunggu harus berbentuk UUID.";
      problems.push(error("waitingLocationId", message));
    }
  }
  if (form.visitType !== "rajal") {
    form.doctors.forEach(({ practitionerId }, index) => {
      if (/^[A-Za-z0-9.-]+$/.test(practitionerId) && !NIK.test(practitionerId)) return;
      const message = `Dokter lain baris ${index + 1}: nomor IHS kosong atau tidak benar.`;
      problems.push(error("doctors", message));
    });
    form.moves.forEach((move, index) => {
      if (UUID.test(move.locationId)) return;
      const message = `Pindah ruang baris ${index + 1}: ID Location SATUSEHAT harus berbentuk UUID.`;
      problems.push(error("moves", message));
    });
  }
  return problems;
}

function inspectTimes(form: VisitForm, now: Date): Problem[] {
  const { visitType, status } = form;
  const admission = visitType === "ranap";
  // Ranap boleh langsung masuk kamar, tanpa tahap menunggu (planned).
  const waiting = !admission || status === "arrived" || form.arrivedAt !== "";
  const needed: (readonly ["arrivedAt" | "triagedAt" | "inProgressAt" | "finishedAt", string])[] = [
    ...(waiting ? [["arrivedAt", admission ? "Jam menunggu kamar" : "Jam datang"] as const] : []),
    ...(visitType === "igd" && status !== "arrived" ? [["triagedAt", "Jam triase"] as const] : []),
    ...(status === "arrived"
      ? []
      : [["inProgressAt", admission ? "Jam masuk kamar" : "Jam dilayani"] as const]),
    ...(status === "finished"
      ? [["finishedAt", admission ? "Jam pulang" : "Jam selesai"] as const]
      : []),
  ];

  const problems: Problem[] = [];
  let previous: { label: string; time: Date } | undefined;
  for (const [field, label] of needed) {
    if (!form[field]) {
      problems.push(error(field, `${label} belum diisi.`));
      continue;
    }
    const time = parseWallClock(form[field]);
    if (!time) {
      problems.push(error(field, `${label} tidak valid. Gunakan format YYYY-MM-DD HH:mm.`));
      continue;
    }
    if (form[field] < EARLIEST) {
      problems.push(error(field, `${label} sebelum 3 Juni 2014, batas terlama SATUSEHAT.`));
    }
    if (time > now) problems.push(error(field, `${label} ada di masa depan.`));
    else if (previous && time < previous.time) {
      problems.push(error(field, `${label} lebih awal dari ${previous.label.toLowerCase()}.`));
    }
    previous = { label, time };
  }
  return problems;
}

/** Observasi, pindah ruang, dan dokter lain: berada di antara jam dilayani dan jam selesai, berurutan. */
function inspectTransfers(form: VisitForm, now: Date): Problem[] {
  const { visitType, status, moves, doctors, observationAt } = form;
  if (visitType === "rajal") return [];
  const problems: Problem[] = [];
  const events = [
    ...(visitType === "igd" && observationAt
      ? [{ field: "observationAt", label: "Jam mulai observasi", at: observationAt }]
      : []),
    ...moves.map(({ at }, index) => ({
      field: "moves",
      label: `Pindah ruang baris ${index + 1}: jam`,
      at,
    })),
    ...doctors.map(({ at }, index) => ({
      field: "doctors",
      label: `Dokter lain baris ${index + 1}: jam`,
      at,
    })),
  ];
  if (status === "arrived") {
    if (events.length === 0) return [];
    return [
      warning("moves", "Pindah ruang dan dokter lain baru dikirim setelah pasien mulai dilayani."),
    ];
  }
  for (const { field, label, at } of events) {
    const time = parseWallClock(at);
    if (!time) {
      problems.push(error(field, `${label} belum benar. Gunakan format YYYY-MM-DD HH:mm.`));
    } else if (time > now) problems.push(error(field, `${label} ada di masa depan.`));
    else if (form.inProgressAt && at < form.inProgressAt) {
      problems.push(error(field, `${label} lebih awal dari jam mulai dilayani.`));
    } else if (status === "finished" && form.finishedAt && at > form.finishedAt) {
      problems.push(error(field, `${label} setelah jam selesai.`));
    }
  }
  moves.forEach(({ at }, index) => {
    const before = moves[index - 1]?.at;
    if (before && at && at <= before) {
      const message = `Pindah ruang baris ${index + 1} harus setelah baris ${index}.`;
      problems.push(error("moves", message));
    }
  });
  return problems;
}

/** Isian khusus IGD, rawat inap, dan cara pulang. */
function inspectCareSetting(form: VisitForm): Problem[] {
  const { visitType, status, dischargeDisposition: disposition } = form;
  const problems: Problem[] = [];
  if (visitType === "ranap") {
    if ((form.waitingLocationName || form.waitingLocationId) && !form.arrivedAt) {
      const message = "Tempat menunggu tidak dikirim: jam menunggu kamar kosong.";
      problems.push(warning("waitingLocationName", message));
    }
    if (!form.serviceClass) problems.push(error("serviceClass", "Kelas perawatan belum dipilih."));
    if (form.admissionOrderId && !UUID.test(form.admissionOrderId)) {
      const message = "ID surat perintah rawat inap harus berbentuk UUID.";
      problems.push(error("admissionOrderId", message));
    } else if (!form.admissionOrderId) {
      const message = "ID surat perintah rawat inap kosong, jadi ranap tidak terhubung ke asalnya.";
      problems.push(warning("admissionOrderId", message));
    }
    if (!form.admitSource) problems.push(warning("admitSource", "Asal pasien belum dipilih."));
  }
  if (visitType === "igd" && status !== "arrived") {
    if (!form.triageLevel) {
      problems.push(warning("triageLevel", "Kondisi pasien tiba belum dipilih."));
    }
    if (!form.triageCategory) {
      problems.push(warning("triageCategory", "Kategori triase belum dipilih."));
    }
    if (form.arrivalTransport === "lain-lain" && !form.arrivalTransportNote) {
      const message = "Sarana kedatangan Lain-lain perlu keterangan.";
      problems.push(warning("arrivalTransportNote", message));
    }
  }
  if (status !== "finished") return problems;

  if (disposition === "oth" && !form.dischargeNote) {
    const message = "Cara pulang Lainnya perlu keterangan, mis. dipindahkan ke rawat inap.";
    problems.push(warning("dischargeNote", message));
  }
  if (visitType !== "ranap" && form.followUp === "737481003" && disposition !== "oth") {
    const message =
      'Pasien lanjut rawat inap: panduan memakai cara pulang "Lainnya" dengan keterangan pindah ke ranap.';
    problems.push(warning("dischargeDisposition", message));
  }
  if (visitType !== "igd" && ["416462003", "TK000323"].includes(disposition)) {
    const message = "Cara pulang Luka-luka dan Bukan gawat darurat hanya ada di IGD.";
    problems.push(error("dischargeDisposition", message));
  }
  const start = parseWallClock(form.inProgressAt);
  const end = parseWallClock(form.finishedAt);
  if (start && end && disposition.startsWith("exp-")) {
    const long = end.getTime() - start.getTime() >= 48 * 3_600_000;
    if (long !== (disposition === "exp-gt48h")) {
      const message = "Meninggal sebelum/sesudah 48 jam tidak cocok dengan lama perawatannya.";
      problems.push(error("dischargeDisposition", message));
    }
  }
  return problems;
}

function inspectDiagnoses({ status, diagnoses }: VisitForm): Problem[] {
  if (status !== "finished") {
    if (diagnoses.length === 0) return [];
    return [warning("diagnoses", "Diagnosis baru dikirim setelah status kunjungan Selesai.")];
  }
  if (diagnoses.length === 0) {
    return [error("diagnoses", "Kunjungan selesai harus punya minimal satu diagnosis.")];
  }

  const problems: Problem[] = [];
  if (diagnoses.filter((diagnosis) => diagnosis.primary).length !== 1) {
    problems.push(error("diagnoses", "Harus ada tepat satu diagnosis primer."));
  }
  if (diagnoses.some(({ primary, certainty }) => primary && certainty)) {
    problems.push(error("diagnoses", "Diagnosis primer harus diagnosis yang sudah ditegakkan."));
  }
  const seen = new Set<string>();
  for (const { code, name, onsetAt } of diagnoses) {
    if (onsetAt && !parseWallClock(onsetAt)) {
      problems.push(error("diagnoses", `Diagnosis ${code}: jam mulai "${onsetAt}" tidak valid.`));
    }
    if (ICD10_WITHOUT_DOT.test(code)) {
      const dotted = `${code.slice(0, 3)}.${code.slice(3)}`;
      problems.push(error("diagnoses", `Kode ICD-10 "${code}" harus memakai titik: ${dotted}.`));
    } else if (!ICD10_PATTERN.test(code)) {
      problems.push(error("diagnoses", `Kode ICD-10 "${code}" tidak valid.`));
    }
    if (!name) problems.push(error("diagnoses", `Nama diagnosis ${code} kosong.`));
    if (seen.has(code)) problems.push(error("diagnoses", `Diagnosis ${code} ditulis dua kali.`));
    seen.add(code);
  }
  return problems;
}
