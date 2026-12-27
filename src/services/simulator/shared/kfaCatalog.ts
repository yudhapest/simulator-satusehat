import { type FetchLike, SatuSehatApiError } from "@digitalmedika/satusehat";

export type KfaNamed = {
  code?: string | null;
  name?: string | null;
  kfa_code?: string | null;
} | null;

/** Jawaban `/kfa-v2/products`. Semua bagiannya dianggap mungkin kosong. */
export type KfaProductDetail = {
  name?: string | null;
  kfa_code?: string | null;
  active?: boolean | null;
  state?: string | null;
  updated_at?: string | null;
  manufacturer?: string | null;
  farmalkes_type?: KfaNamed;
  dosage_form?: KfaNamed;
  controlled_drug?: KfaNamed;
  rute_pemberian?: KfaNamed;
  uom?: KfaNamed;
  ucum?: { name?: string | null; cs_code?: string | null } | null;
  product_template?: KfaNamed;
  active_ingredients?: (KfaNamed & {
    zat_aktif?: string | null;
    kekuatan_zat_aktif?: string | null;
  })[];
  packaging_ids?: {
    name?: string | null;
    kfa_code?: string | null;
    pack_price?: number | null;
  }[];
  dosage_usage?: { display_name?: string | null }[];
  identifier_ids?: { code?: string | null; name?: string | null; source_name?: string | null }[];
  tags?: KfaNamed[];
  replacement?: { product?: KfaNamed; template?: KfaNamed } | null;
  [field: string]: unknown;
};

export type KfaPage = { total?: number; items?: { data?: KfaProductDetail[] | null } | null };

/** Kamus Farmasi dan Alat Kesehatan (KFA). Hanya membaca. */
export interface KfaCatalog {
  listProducts(query: { type: "farmasi" | "alkes"; page: number; size: number }): Promise<KfaPage>;
  /** null: kodenya tidak ada di KFA. */
  getProduct(code: string): Promise<KfaProductDetail | null>;
}

export function createKfaCatalog(options: {
  /** Mis. https://api-satusehat-stg.dto.kemkes.go.id */
  origin: string;
  accessToken: () => Promise<string>;
  fetch: FetchLike;
  timeoutMs: number;
}): KfaCatalog {
  async function read(path: string, query: Record<string, string>): Promise<unknown> {
    const response = await options.fetch(
      `${options.origin}/kfa-v2${path}?${new URLSearchParams(query)}`,
      {
        headers: { authorization: `Bearer ${await options.accessToken()}` },
        signal: AbortSignal.timeout(options.timeoutMs),
      }
    );
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) throw new SatuSehatApiError("KFA menolak", response.status, body);
    return body;
  }

  return {
    async listProducts({ type, page, size }) {
      const query = { page: String(page), size: String(size), product_type: type };
      return ((await read("/products/all", query)) ?? {}) as KfaPage;
    },
    async getProduct(code) {
      const body = (await read("/products", { identifier: "kfa", code })) as {
        result?: KfaProductDetail | null;
      } | null;
      return body?.result ?? null;
    },
  };
}
