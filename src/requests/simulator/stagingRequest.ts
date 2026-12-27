import { z } from "zod";

export const STAGING_RESOURCES = [
  "location",
  "practitioner",
  "patient",
  "medication",
  "device",
  "encounter",
] as const;

export type StagingResource = (typeof STAGING_RESOURCES)[number];

export const stagingListQuerySchema = z.object({
  resource: z.enum(STAGING_RESOURCES),
  page: z.coerce.number().int().min(1).default(1),
  rows: z.coerce.number().int().min(1).max(200).default(50),
  search: z.string().trim().max(100).default(""),
});

export type StagingListQuery = z.infer<typeof stagingListQuerySchema>;

export const stagingLabels = { resource: "Jenis data", search: "Pencarian" };

export const stagingListResponse = z.object({
  total: z.number(),
  rows: z.array(z.record(z.string(), z.union([z.string(), z.number(), z.null()]))),
});

export const stagingPullSchema = z.object({ resource: z.enum(STAGING_RESOURCES) });

export const stagingStateResponse = z.object({
  count: z.number(),
  /** null: belum pernah diambil sejak aplikasi menyala. */
  pulledAt: z.string().nullable(),
  /** Bagian yang gagal atau tidak lengkap. */
  notes: z.array(z.string()),
});

export type StagingState = z.infer<typeof stagingStateResponse>;

export const stagingSummaryResponse = z.record(z.enum(STAGING_RESOURCES), stagingStateResponse);

export type StagingSummary = z.infer<typeof stagingSummaryResponse>;
