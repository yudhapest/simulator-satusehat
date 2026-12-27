import { z } from "zod";
import { optional, text, time } from "./fieldTypes";

export const INPATIENT_CLASSES = [
  "1",
  "2",
  "3",
  "vip",
  "vvip",
  "kris-a",
  "kris-b",
  "kris-c",
] as const;

export const CLASS_CHANGES = ["kelas-tetap", "naik-kelas", "turun-kelas", "titip-rawat"] as const;

/**
 * Isian yang hanya ada di IGD atau rawat inap. Mengikuti contoh request resmi SATUSEHAT
 * untuk Gawat Darurat dan Rawat Inap; diabaikan pada jenis kunjungan lain.
 */
export const careSettingShape = {
  // IGD
  triagedAt: time,
  /** Jam pindah ke observasi (kelas OBSENC); kosong bila tidak diobservasi. */
  observationAt: time,
  arrivalTransport: optional(["ambulans", "mobil", "motor", "lain-lain"]),
  arrivalTransportNote: text(255),
  referralLetter: optional(["yes", "no"]),
  triageLevel: optional([
    "resusitasi",
    "emergensi",
    "urgent",
    "less-urgent",
    "non-urgent",
    "death-on-arrival",
  ]),
  airway: text(500),
  breathing: text(500),
  circulation: text(500),
  disability: text(500),
  exposure: text(500),
  triageCategory: optional(["merah", "kuning", "hijau", "hitam"]),
  // Rawat inap
  admitSource: optional(["emd", "outp", "hosp-trans", "gp", "mp", "born", "other"]),
  serviceClass: optional(INPATIENT_CLASSES),
  /** Kelas pada kamar pertama, mis. titip rawat. */
  initialUpgradeClass: z.enum(CLASS_CHANGES).default("kelas-tetap"),
  /** Tempat menunggu kamar, mis. IGD; kosong berarti langsung di kamarnya. */
  waitingLocationName: text(255),
  waitingLocationId: text(64),
  /** ID ServiceRequest Surat Perintah Rawat Inap di SATUSEHAT. */
  admissionOrderId: text(64),
  /** Pindah ruang, untuk IGD dan rawat inap. */
  moves: z
    .array(
      z.object({
        at: time,
        locationName: text(255),
        locationId: text(64),
        serviceClass: optional(INPATIENT_CLASSES),
        upgradeClass: z.enum(CLASS_CHANGES).default("kelas-tetap"),
      })
    )
    .max(50)
    .default([]),
};

export const careSettingLabels = {
  triagedAt: "Jam triase",
  observationAt: "Jam mulai observasi",
  arrivalTransport: "Sarana kedatangan",
  arrivalTransportNote: "Keterangan sarana",
  referralLetter: "Surat pengantar rujukan",
  triageLevel: "Kondisi pasien tiba",
  airway: "Airway",
  breathing: "Breathing",
  circulation: "Circulation",
  disability: "Disability",
  exposure: "Exposure",
  triageCategory: "Kategori triase",
  admitSource: "Asal pasien",
  serviceClass: "Kelas perawatan",
  initialUpgradeClass: "Status kelas awal",
  waitingLocationName: "Tempat menunggu",
  waitingLocationId: "ID tempat menunggu",
  admissionOrderId: "ID surat perintah rawat inap",
  moves: "Pindah ruang",
};
