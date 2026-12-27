import { AsyncLocalStorage } from "node:async_hooks";

type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

/** Request dan response terakhir ke FHIR. Header tidak direkam karena memuat token. */
export interface HttpExchange {
  url?: string;
  request?: unknown;
  status?: number;
  response?: unknown;
}

const current = new AsyncLocalStorage<HttpExchange>();

/** Menjalankan `run` sambil mengisi `exchange` dengan lalu lintas HTTP yang terjadi di dalamnya. */
export function recordExchange<T>(exchange: HttpExchange, run: () => Promise<T>): Promise<T> {
  return current.run(exchange, run);
}

/** Membungkus fetch supaya bisa direkam. Permintaan token (di luar /fhir-r4/) tidak pernah direkam. */
export function createRecordingFetch(send: FetchLike): FetchLike {
  return async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    const exchange = current.getStore();
    if (!exchange || !new URL(url).pathname.startsWith("/fhir-r4/")) return send(input, init);

    exchange.url = url;
    exchange.request = typeof init?.body === "string" ? parseJson(init.body) : undefined;
    const response = await send(input, init);
    exchange.status = response.status;
    exchange.response = parseJson(await response.clone().text());
    return response;
  };
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
