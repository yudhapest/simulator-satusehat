import { z } from "zod";

export const kfaParamsSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{7,12}$/, "bukan kode KFA"),
});

export const kfaLabels = { code: "Kode KFA" };

export const kfaDetailResponse = z.object({
  code: z.string(),
  name: z.string(),
  /** Isian yang dikelompokkan untuk ditampilkan; nilainya teks biasa. */
  rows: z.array(z.object({ group: z.string(), name: z.string(), value: z.string() })),
  /** Jawaban KFA apa adanya. */
  raw: z.unknown(),
});

export type KfaDetail = z.infer<typeof kfaDetailResponse>;
