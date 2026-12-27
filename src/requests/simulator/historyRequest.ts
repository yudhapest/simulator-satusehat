import { z } from "zod";
import { flowStepSchema, problemSchema } from "./visitRequest";

export const historyListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  rows: z.coerce.number().int().min(1).max(200).default(50),
});

export const historyParamsSchema = z.object({ id: z.coerce.number().int().min(1) });

export const historyRowSchema = z.object({
  id: z.number(),
  createdAt: z.string(),
  kind: z.enum(["check", "send"]),
  registrationNumber: z.string(),
  status: z.enum(["success", "error"]),
  message: z.string(),
});

export type HistoryRow = z.infer<typeof historyRowSchema>;

export const historyListResponse = z.object({ total: z.number(), rows: z.array(historyRowSchema) });

export const historyDetailResponse = historyRowSchema.extend({
  problems: z.array(problemSchema),
  steps: z.array(flowStepSchema),
});

export type HistoryDetail = z.infer<typeof historyDetailResponse>;
