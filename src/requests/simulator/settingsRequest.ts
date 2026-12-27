import { z } from "zod";

const text = (max = 200) => z.string().trim().max(max, `maksimal ${max} huruf`);
/** Rahasia tidak pernah dikirim ke layar, jadi null berarti "pakai yang sudah tersimpan". */
const secret = z.string().max(500).nullable();
const port = z.coerce.number("harus angka").int().min(1, "minimal 1").max(65535, "maksimal 65535");
/** AE title DICOM: paling panjang 16 huruf. */
const aeTitle = text(16).regex(/^[\x20-\x7e]*$/, "hanya boleh huruf dan angka biasa");

const credentials = z.object({
  clientId: text(),
  clientSecret: secret,
  organizationId: text(64),
});

export const SATUSEHAT_ENVIRONMENTS = ["staging", "production"] as const;

export const settingsBodySchema = z.object({
  satusehat: z.object({
    environment: z.enum(SATUSEHAT_ENVIRONMENTS),
    staging: credentials,
    production: credentials,
  }),
  icd: z.object({ clientId: text(), clientSecret: secret }),
  dicom: z.object({ host: text(), port, calledAe: aeTitle, callingAe: aeTitle }),
});

export type SettingsBody = z.infer<typeof settingsBodySchema>;

export const settingsLabels = {
  clientId: "Client ID",
  clientSecret: "Client secret",
  organizationId: "Organization ID",
  host: "Alamat router",
  port: "Port",
  calledAe: "AE title router",
  callingAe: "AE title simulator",
};

/** `hasX`: rahasianya sudah tersimpan. Isinya sendiri tidak pernah keluar dari server. */
const credentialsView = z.object({
  clientId: z.string(),
  hasClientSecret: z.boolean(),
  organizationId: z.string(),
});

export const settingsViewResponse = z.object({
  satusehat: z.object({
    environment: z.enum(SATUSEHAT_ENVIRONMENTS),
    staging: credentialsView,
    production: credentialsView,
  }),
  icd: credentialsView.omit({ organizationId: true }),
  dicom: settingsBodySchema.shape.dicom,
});

export type SettingsView = z.infer<typeof settingsViewResponse>;

export const settingsTestSchema = z.object({
  target: z.enum(["satusehat", "icd", "dicom"]),
  settings: settingsBodySchema,
});

export type SettingsTarget = z.infer<typeof settingsTestSchema>["target"];

export const settingsTestResponse = z.object({ ok: z.boolean(), message: z.string() });
export const settingsSavedResponse = z.object({ message: z.string() });
