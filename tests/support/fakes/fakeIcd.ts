import { IcdService } from "../../../src/services/simulator/icd/icdService";

const BASE = "http://id.who.int/icd/release/10/2010";
const entity = (classKind: string, title: string, child: string[] = []) => ({
  classKind,
  title: { "@language": "en", "@value": title },
  child: child.map((code) => `${BASE}/${code}`),
});

const ENTITIES: Record<string, object> = {
  "": entity("", "ICD-10", ["X"]),
  X: entity("chapter", "Diseases of the respiratory system", ["J00-J06"]),
  "J00-J06": entity("block", "Acute upper respiratory infections", ["J00", "J06"]),
  J00: entity("category", "<i>Acute</i> nasopharyngitis"),
  J06: entity("category", "Acute upper respiratory infections of multiple sites", ["J06.9"]),
  "J06.9": entity("category", "Acute upper respiratory infection, unspecified"),
};

/** WHO ICD API tiruan sesuai spesifikasi v2: mencatat permintaan, tanpa jaringan. */
export function createFakeIcd(options: { rejectToken?: boolean; offline?: boolean } = {}) {
  const requests: string[] = [];
  const icd = new IcdService({ clientId: "id-uji", clientSecret: "rahasia-uji" }, async (input) => {
    if (options.offline) throw new TypeError("fetch failed");
    const url = String(input);
    requests.push(url);
    if (url.endsWith("/connect/token")) {
      if (options.rejectToken) return Response.json({ error: "invalid_client" }, { status: 400 });
      return Response.json({ access_token: "token-uji", expires_in: 3600 });
    }
    const code = decodeURIComponent(url.split("/10/2010")[1]?.slice(1) ?? "");
    const found = ENTITIES[code];
    return found ? Response.json(found) : new Response(null, { status: 404 });
  });
  return { icd, requests };
}
