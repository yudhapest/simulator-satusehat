import { z } from "zod";

/** Bentuk isian form kunjungan yang dipakai bersama oleh semua bagian. */
export const text = (max: number) => z.string().trim().max(max).default("");
export const code = text(20).transform((value) => value.replace(/\s+/g, ""));
/** Angka ditulis sebagai teks supaya isi yang salah tampil di hasil pemeriksaan. */
export const number = text(12).transform((value) => value.replace(",", "."));
/** "YYYY-MM-DD HH:mm" (WIB) atau kosong. */
export const time = text(16);
export const rows = <Row extends z.ZodType>(row: Row) => z.array(row).max(200).default([]);
/** Pilihan yang boleh kosong. */
export const optional = <const Values extends readonly [string, ...string[]]>(values: Values) =>
  z.enum(["", ...values]).default("");
export const keys = <Key extends string>(object: Record<Key, unknown>) =>
  Object.keys(object) as [Key, ...Key[]];
