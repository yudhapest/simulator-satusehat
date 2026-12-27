import { createSatuSehatClient } from "@digitalmedika/satusehat";
import { createRecordingFetch } from "../shared/httpExchange";

/**
 * Client SDK yang tidak pernah menyentuh jaringan: setiap create/update divalidasi penuh oleh SDK,
 * lalu dijawab dengan data yang sama ditambah id contoh.
 */
export function createDryRunClient() {
  let sequence = 0;
  return createSatuSehatClient({
    environment: "sandbox",
    accessToken: "dry-run",
    fetch: createRecordingFetch(async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      sequence += 1;
      return Response.json(
        { ...body, id: body.id ?? `contoh-${sequence}` },
        { status: init?.method === "POST" ? 201 : 200 }
      );
    }),
  });
}
