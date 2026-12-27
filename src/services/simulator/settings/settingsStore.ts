import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Env } from "../../../config/env";
import {
  settingsBodySchema,
  type SettingsBody,
  type SettingsView,
} from "../../../requests/simulator/settingsRequest";
import type { SatuSehatAccount } from "../shared/satuSehatTarget";

/** Isi Pengaturan yang lengkap: setiap rahasia sudah berupa teks, bukan null. */
type WithSecrets<T> = T extends string | number | boolean
  ? T
  : { [Key in keyof T]: WithSecrets<NonNullable<T[Key]>> };
export type Settings = WithSecrets<SettingsBody>;

/**
 * Pengaturan dari layar, disimpan di satu berkas di komputer ini. Selama berkasnya belum ada, isinya
 * diambil dari .env; sesudah disimpan sekali, .env tidak dipakai lagi untuk bagian ini.
 *
 * Berkasnya teks biasa (tidak dienkripsi) yang hanya bisa dibuka akun komputer ini (mode 600).
 */
export class SettingsStore {
  readonly current: Settings;

  constructor(
    private file: string,
    env: Env
  ) {
    this.current = readFile(file) ?? settingsFromEnv(env);
  }

  /** Untuk layar: tanpa rahasia, hanya keterangan sudah terisi atau belum. */
  getView(): SettingsView {
    const { satusehat, icd, dicom } = this.current;
    const withoutSecret = ({ clientSecret, ...rest }: SatuSehatAccount) => ({
      ...rest,
      hasClientSecret: clientSecret !== "",
    });
    return {
      satusehat: {
        environment: satusehat.environment,
        staging: withoutSecret(satusehat.staging),
        production: withoutSecret(satusehat.production),
      },
      icd: { clientId: icd.clientId, hasClientSecret: icd.clientSecret !== "" },
      dicom,
    };
  }

  /** Mengisi rahasia yang tidak diubah (null) dengan yang tersimpan. */
  merge({ satusehat, icd, dicom }: SettingsBody): Settings {
    const saved = this.current;
    const withSavedSecret = (key: "staging" | "production") => ({
      ...satusehat[key],
      clientSecret: satusehat[key].clientSecret ?? saved.satusehat[key].clientSecret,
    });
    return {
      satusehat: {
        environment: satusehat.environment,
        staging: withSavedSecret("staging"),
        production: withSavedSecret("production"),
      },
      icd: { ...icd, clientSecret: icd.clientSecret ?? saved.icd.clientSecret },
      dicom,
    };
  }

  /** Berlaku setelah aplikasi dirakit ulang (lihat server.ts). */
  save(body: SettingsBody): void {
    const file = path.resolve(this.file);
    mkdirSync(path.dirname(file), { recursive: true });
    // Ditulis ke berkas lain dulu, supaya yang lama tidak rusak bila terputus di tengah.
    const draft = `${file}.tmp`;
    writeFileSync(draft, JSON.stringify(this.merge(body), null, 2), { mode: 0o600 });
    chmodSync(draft, 0o600);
    renameSync(draft, file);
  }
}

function readFile(file: string): Settings | null {
  let content: string;
  try {
    content = readFileSync(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
  try {
    return settingsBodySchema.parse(JSON.parse(content)) as Settings;
  } catch {
    // Isinya tidak ikut ditulis di pesan karena memuat kredensial.
    throw new Error(`Berkas pengaturan ${file} rusak. Hapus berkasnya lalu isi ulang di layar.`);
  }
}

function settingsFromEnv(env: Env): Settings {
  return {
    satusehat: {
      environment: "staging",
      staging: {
        clientId: env.SATUSEHAT_CLIENT_ID,
        clientSecret: env.SATUSEHAT_CLIENT_SECRET,
        organizationId: env.SATUSEHAT_ORGANIZATION_ID,
      },
      production: { clientId: "", clientSecret: "", organizationId: "" },
    },
    icd: { clientId: env.WHO_ICD_CLIENT_ID, clientSecret: env.WHO_ICD_CLIENT_SECRET },
    dicom: { host: "", port: 11112, calledAe: "", callingAe: "SIMULATOR" },
  };
}
