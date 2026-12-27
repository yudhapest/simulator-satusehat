import { z } from "zod";

const accession = z.string().trim().min(1, "wajib dipilih").max(64);

export const imagingOrderSchema = z.object({
  accession: z.string(),
  name: z.string(),
  code: z.string(),
  modality: z.string(),
  sentAt: z.string(),
});

export type ImagingOrder = z.infer<typeof imagingOrderSchema>;

export const imagingOrdersResponse = z.array(imagingOrderSchema);

export const accessionSchema = z.object({ accession });

export const dicomMessageResponse = z.object({
  message: z.string(),
  studyUid: z.string().optional(),
});

export const imagingStudyResponse = z.object({
  imagingStudyId: z.string().nullable(),
  message: z.string(),
  raw: z.unknown(),
});

export type ImagingStudyResult = z.infer<typeof imagingStudyResponse>;

export const radiologyReportSchema = z.object({
  accession,
  result: z.string().trim().max(4000),
  conclusion: z.string().trim().max(1000),
});

export type RadiologyReportBody = z.infer<typeof radiologyReportSchema>;

export const dicomLabels = {
  accession: "Permintaan radiologi",
  result: "Hasil bacaan",
  conclusion: "Kesimpulan",
};
