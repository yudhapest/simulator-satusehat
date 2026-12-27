import { z } from "zod";

/** Kode (J06.9), blok (J00-J06), atau bab (X). */
const icdCode = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9.-]{0,9}$/, "bukan kode ICD-10");

export const icdParamsSchema = z.object({ code: icdCode });

/** EasyUI tree mengirim `id` simpul yang dibuka; kosong berarti daftar bab. */
export const icdTreeQuerySchema = z.object({ id: icdCode.optional() });

export const icdLabels = { code: "Kode ICD-10", id: "Kode ICD-10" };

export const icdEntryResponse = z.object({ code: z.string(), name: z.string() });

export type IcdEntry = z.infer<typeof icdEntryResponse>;

export const icdNodeSchema = z.object({
  id: z.string(),
  text: z.string(),
  state: z.enum(["open", "closed"]),
  /** Hanya terisi untuk kode yang bisa dipakai sebagai diagnosis; bab dan blok tidak. */
  entry: icdEntryResponse.nullable(),
});

export const icdTreeResponse = z.array(icdNodeSchema);
export type IcdNode = z.infer<typeof icdNodeSchema>;
