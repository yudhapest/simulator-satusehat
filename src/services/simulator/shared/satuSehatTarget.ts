import {
  createClientCredentialsTokenProvider,
  createSatuSehatClient,
  type SatuSehatClient,
} from "@digitalmedika/satusehat";
import { createKfaCatalog, type KfaCatalog } from "./kfaCatalog";
import { createRecordingFetch } from "./httpExchange";

const ORIGINS = {
  staging: "https://api-satusehat-stg.dto.kemkes.go.id",
  production: "https://api-satusehat.kemkes.go.id",
};
const TIMEOUT_MS = 30_000;

export interface SatuSehatAccount {
  organizationId: string;
  clientId: string;
  clientSecret: string;
}

/** Server yang dipilih di Pengaturan, dengan akun untuk masing-masing server. */
export type SatuSehatAccounts = {
  environment: keyof typeof ORIGINS;
} & Record<keyof typeof ORIGINS, SatuSehatAccount>;

/** Hanya operasi baca: penulisan dari Get ditolak saat kompilasi. */
export type DirectoryClient = {
  [R in "location" | "encounter" | "patient" | "practitioner" | "imagingStudy"]: Pick<
    SatuSehatClient[R],
    "search"
  >;
};

/** Server SATUSEHAT yang dibaca tombol Get. */
export interface DirectoryTarget {
  production: boolean;
  /** Client khusus baca untuk tombol Get; data lama yang tidak sesuai skema SDK tetap terbaca. */
  readClient: DirectoryClient;
  /** Katalog obat dan alkes resmi, untuk Get Obat dan Get Alkes. */
  kfa: KfaCatalog;
  organizationId: string;
  patientIdentifier: string;
  practitionerIdentifier: string;
}

/** Tujuan Kirim. Selalu server staging Kemenkes; tidak ada pilihan produksi. */
export interface StagingTarget extends DirectoryTarget {
  production: false;
  client: SatuSehatClient;
}

type TestIdentifiers = Pick<DirectoryTarget, "patientIdentifier" | "practitionerIdentifier">;

export interface SatuSehatTargets {
  /** Tujuan tombol Get; null bila kredensialnya belum lengkap. */
  directory: DirectoryTarget | null;
  /** Tujuan Kirim. Hanya ada bila servernya staging. */
  staging: StagingTarget | null;
}

/**
 * Client SATUSEHAT sesuai Pengaturan. Produksi hanya untuk membaca: client yang bisa menulis tidak
 * pernah dibuat untuk produksi, jadi Kirim tidak mungkin mengarah ke sana.
 */
export function createSatuSehatTargets(
  { environment, ...accounts }: SatuSehatAccounts,
  identifiers: TestIdentifiers
): SatuSehatTargets {
  const { clientId, clientSecret, organizationId } = accounts[environment];
  if (!clientId || !clientSecret || !organizationId) return { directory: null, staging: null };

  const config = {
    environment: environment === "production" ? "production" : "sandbox",
    credentials: { clientId, clientSecret },
    timeoutMs: TIMEOUT_MS,
  } as const;
  const directory = {
    readClient: createSatuSehatClient({ ...config, validateResponse: false }),
    kfa: createKfaCatalog({
      origin: ORIGINS[environment],
      accessToken: createTokenProvider(environment, clientId, clientSecret),
      fetch,
      timeoutMs: TIMEOUT_MS,
    }),
    organizationId,
    ...identifiers,
  };
  if (environment === "production") {
    return { directory: { ...directory, production: true }, staging: null };
  }
  const staging: StagingTarget = {
    ...directory,
    production: false,
    client: createSatuSehatClient({ ...config, fetch: createRecordingFetch(fetch) }),
  };
  return { directory: staging, staging };
}

export function createTokenProvider(
  environment: keyof typeof ORIGINS,
  clientId: string,
  clientSecret: string
) {
  return createClientCredentialsTokenProvider({
    clientId,
    clientSecret,
    authBaseUrl: `${ORIGINS[environment]}/oauth2/v1`,
    timeoutMs: TIMEOUT_MS,
  });
}
