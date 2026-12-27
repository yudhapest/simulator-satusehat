import createError from "http-errors";
import type { IcdEntry, IcdNode } from "../../../requests/simulator/icdRequest";
import { runInBatches } from "../../../utils/runInBatches";

const TOKEN_URL = "https://icdaccessmanagement.who.int/connect/token";
/** SATUSEHAT memakai ICD-10 versi 2010 untuk diagnosis kunjungan. */
const RELEASE_URL = "https://id.who.int/icd/release/10/2010";
const TIMEOUT_MS = 20_000;
const PARALLEL = 6;

export interface IcdCredentials {
  clientId: string;
  clientSecret: string;
}

type WhoEntity = {
  title?: { "@value"?: string };
  code?: string;
  classKind?: string;
  /** Alamat anak; hanya bagian terakhirnya (kode) yang dipakai. */
  child?: string[];
};

/**
 * ICD-10 resmi dari WHO ICD API (https://icd.who.int/icdapi). Yang keluar hanya kode diagnosis,
 * tanpa data pasien. Jawaban disimpan di memori selama aplikasi menyala.
 */
export class IcdService {
  private token: { value: string; expiresAt: number } | undefined;
  private entities = new Map<string, Promise<WhoEntity>>();

  constructor(
    /** null: kredensial WHO belum diisi di Pengaturan. */
    private credentials: IcdCredentials | null,
    private send: typeof fetch = fetch
  ) {}

  get ready() {
    return this.credentials !== null;
  }

  /** Gagal bila kuncinya ditolak atau WHO tidak bisa dihubungi. */
  async ping() {
    await this.getEntity("");
  }

  async find(input: string): Promise<IcdEntry> {
    const code = withDot(input);
    const entry = toEntry(await this.getEntity(code), code);
    if (!entry) throw createError.NotFound(`${code} adalah bab atau blok, bukan kode diagnosis.`);
    return entry;
  }

  /** Isi satu bab, blok, atau kategori. WHO hanya memberi alamat anak, jadi judulnya diambil satu-satu. */
  async listChildren(parent = ""): Promise<IcdNode[]> {
    const { child = [] } = await this.getEntity(parent);
    const codes = child.map((uri) => decodeURIComponent(uri.split("/").at(-1) ?? ""));
    return runInBatches(codes.filter(Boolean), PARALLEL, async (id) => {
      const entity = await this.getEntity(id);
      return {
        id,
        text: `${id} ${entity.title?.["@value"] ?? ""}`.trim(),
        state: entity.child?.length ? ("closed" as const) : ("open" as const),
        entry: toEntry(entity, id),
      };
    });
  }

  private getEntity(code: string): Promise<WhoEntity> {
    let entity = this.entities.get(code);
    if (!entity) {
      entity = this.load(code);
      this.entities.set(code, entity);
      // Yang gagal boleh dicoba lagi.
      entity.catch(() => this.entities.delete(code));
    }
    return entity;
  }

  private async load(code: string): Promise<WhoEntity> {
    const url = code ? `${RELEASE_URL}/${encodeURIComponent(code)}` : RELEASE_URL;
    const response = await this.request(url, {
      headers: {
        authorization: `Bearer ${await this.getAccessToken()}`,
        accept: "application/json",
        "accept-language": "en",
        "api-version": "v2",
      },
    });
    if (response.status === 404) {
      throw createError.NotFound(`Kode ${code} tidak ditemukan di ICD-10 2010 WHO.`);
    }
    if (response.status === 401) this.token = undefined;
    if (!response.ok) {
      throw createError.FailedDependency(`WHO ICD API menolak (HTTP ${response.status}).`);
    }
    return (await response.json()) as WhoEntity;
  }

  private async getAccessToken(): Promise<string> {
    if (!this.credentials) {
      throw createError.Conflict(
        "Sumber ICD-10 belum diatur. Isi kuncinya di Pengaturan, bagian WHO ICD."
      );
    }
    if (this.token && this.token.expiresAt > Date.now()) return this.token.value;

    const { clientId, clientSecret } = this.credentials;
    const response = await this.request(TOKEN_URL, {
      method: "POST",
      headers: {
        authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
      },
      body: new URLSearchParams({ grant_type: "client_credentials", scope: "icdapi_access" }),
    });
    if (!response.ok) {
      throw createError.FailedDependency(
        `WHO menolak WHO_ICD_CLIENT_ID atau WHO_ICD_CLIENT_SECRET (HTTP ${response.status}).`
      );
    }
    const body = (await response.json()) as { access_token: string; expires_in?: number };
    // Diperbarui semenit lebih awal supaya tidak kedaluwarsa di tengah permintaan.
    const lifetime = (body.expires_in ?? 3600) - 60;
    this.token = { value: body.access_token, expiresAt: Date.now() + lifetime * 1000 };
    return body.access_token;
  }

  private async request(url: string, init: RequestInit): Promise<Response> {
    try {
      return await this.send(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (cause) {
      throw createError(424, "WHO ICD API tidak bisa dihubungi. Periksa koneksi internet.", {
        cause,
      });
    }
  }
}

/** Kode kadang ditulis tanpa titik: J069 menjadi J06.9. */
function withDot(code: string): string {
  return code.replace(/^([A-Z]\d[0-9A-Z])([0-9A-Z]+)$/, "$1.$2");
}

function toEntry(entity: WhoEntity, code: string): IcdEntry | null {
  const name = entity.title?.["@value"]?.trim();
  if (entity.classKind !== "category" || !name) return null;
  return { code: entity.code || code, name };
}
