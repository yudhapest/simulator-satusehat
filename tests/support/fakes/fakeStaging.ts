import { setTimeout } from "node:timers/promises";
import { createSatuSehatClient, type FetchLike } from "@digitalmedika/satusehat";
import { createRecordingFetch } from "../../../src/services/simulator/shared/httpExchange";
import { createKfaCatalog } from "../../../src/services/simulator/shared/kfaCatalog";
import type { StagingTarget } from "../../../src/services/simulator/shared/satuSehatTarget";

export interface FakeRequest {
  method: string;
  path: string;
  body: string;
}

/** Potongan detail seperti jawaban KFA: teks panjangnya HTML, sebagian isinya kosong. */
const KFA_DETAIL = {
  state: "valid",
  nie: "DKL0000000001A1",
  het_price: 234000,
  dosage_form: { code: "BS066", name: "Tablet" },
  rute_pemberian: { code: "O", name: "Oral" },
  active_ingredients: [
    { kfa_code: "91000001", zat_aktif: "Zat Uji", kekuatan_zat_aktif: "500 mg" },
  ],
  atc_l1: { code: null, name: null },
  indication: '<p style="x">Infeksi &amp; demam</p><p>Nyeri &lt;3 hari<br></p><script>x</script>',
  med_dev_jenis: null,
  replacement: { product: null, template: null },
};

const ENCOUNTER_ID = "88888888-8888-4888-8888-888888888888";

/** Staging tiruan di memori: mencatat semua yang dikirim, tanpa jaringan. */
export function createFakeStaging(
  options: {
    rejectConditions?: boolean;
    rejectEncounterSearch?: boolean;
    duplicateFamilyHistory?: boolean;
    /** Halaman katalog KFA yang gagal dibaca. */
    rejectKfaPage?: number;
    emptyKfaPages?: boolean;
    offline?: boolean;
    /** Jawaban pencarian ImagingStudy; kosong berarti belum ada. */
    imagingStudy?: object;
    /** POST ke-n (mulai 1): `lost` tersimpan tetapi jawabannya hilang, `hung` tidak pernah dijawab. */
    broken?: { post: number; as: "lost" | "hung" | "unavailable" };
    /** Pencarian data kunjungan: ditolak, tidak bisa dihubungi, atau hasilnya terpotong. */
    search?: "rejected" | "offline" | "truncated";
  } = {}
) {
  const requests: FakeRequest[] = [];
  let sequence = 0;
  let posts = 0;
  /** Yang tersimpan, seperti di server sungguhan. */
  const stored = new Map<string, Record<string, unknown>>();

  /** Mencari menurut identifier, Encounter, atau pasien. */
  function searchStored(url: URL) {
    const type = url.pathname.split("/").at(-1);
    const { identifier, encounter, context, subject, patient } = Object.fromEntries(
      url.searchParams
    );
    const wanted = [
      ...(encounter || context ? [`"Encounter/${encounter ?? context}"`] : []),
      ...(subject || patient ? [`"Patient/${subject ?? patient}"`] : []),
      ...(identifier ? [`"value":"${identifier.split("|")[1]}"`] : []),
    ];
    const entry = [...stored.values()]
      .filter((row) => row.resourceType === type)
      .filter((row) => wanted.every((text) => JSON.stringify(row).includes(text)))
      .map((resource) => ({ resource }));
    const link = [{ relation: "next", url: "https://staging.uji/berikutnya" }];
    return Response.json({
      ...{ resourceType: "Bundle", type: "searchset" },
      ...(options.search === "truncated" ? { total: 0, entry: [], link } : { entry }),
    });
  }

  const bundle = (resource: object | null) =>
    Response.json({
      resourceType: "Bundle",
      type: "searchset",
      total: resource ? 1 : 0,
      entry: resource ? [{ resource }] : [],
    });

  const config = {
    environment: "sandbox",
    accessToken: "uji",
    fetch: createRecordingFetch(async (input, init) => {
      if (options.offline) throw new TypeError("fetch failed");
      // Jeda kecil seperti jaringan sungguhan, supaya dua pengiriman benar-benar bertumpuk.
      await setTimeout(10);
      const url = new URL(String(input));
      const method = init?.method ?? "GET";
      const body = String(init?.body ?? "");
      requests.push({ method, path: url.pathname + url.search, body });
      if (method === "GET") {
        const name = [{ use: "official", text: "Nama Uji" }];
        if (url.pathname.endsWith("/Patient")) {
          return bundle({ resourceType: "Patient", id: "PASIEN-UJI", name });
        }
        if (url.pathname.endsWith("/Practitioner")) {
          return bundle({ resourceType: "Practitioner", id: "DOKTER-UJI", name });
        }
        const lookup = ["identifier", "encounter", "context", "subject", "patient"];
        if (
          !/\/(ImagingStudy|Location)$/.test(url.pathname) &&
          lookup.some((name) => url.searchParams.has(name))
        ) {
          if (options.search === "offline") throw new TypeError("fetch failed");
          if (options.search === "rejected") return Response.json({}, { status: 400 });
          return searchStored(url);
        }
        if (url.pathname.endsWith("/Encounter")) {
          if (options.rejectEncounterSearch) return Response.json({}, { status: 403 });
          return bundle({
            resourceType: "Encounter",
            id: ENCOUNTER_ID,
            status: "finished",
            identifier: [{ value: "REG-UJI-1" }],
            period: { start: "2026-12-01T01:00:00+00:00" },
            subject: { reference: "Patient/PASIEN-UJI", display: "Nama Uji" },
            participant: [
              { individual: { reference: "Practitioner/DOKTER-LAIN", display: "Dokter Lain" } },
            ],
          });
        }
        if (url.pathname.endsWith("/ImagingStudy")) {
          return bundle(options.imagingStudy ?? null);
        }
        return bundle({
          resourceType: "Location",
          id: "99999999-9999-4999-8999-999999999999",
          status: "active",
          name: "Lokasi Uji",
          mode: "instance",
        });
      }
      if (options.rejectConditions && url.pathname.endsWith("/Condition")) {
        return Response.json(
          { resourceType: "OperationOutcome", issue: [{ details: { text: "Kode ditolak" } }] },
          { status: 400 }
        );
      }
      if (options.duplicateFamilyHistory && url.pathname.endsWith("/FamilyMemberHistory")) {
        const text = "Found duplicate, RuleNumber: 20002";
        return Response.json(
          { resourceType: "OperationOutcome", issue: [{ details: { text } }] },
          { status: 400 }
        );
      }
      if (method === "POST") posts += 1;
      const broken = method === "POST" && options.broken?.post === posts ? options.broken : null;
      if (broken?.as === "unavailable") return Response.json({}, { status: 503 });
      const resource = JSON.parse(body) as Record<string, unknown>;
      sequence += 1;
      const id = String(
        resource.id ?? `00000000-0000-4000-8000-${String(sequence).padStart(12, "0")}`
      );
      stored.set(id, { ...resource, id });
      if (broken?.as === "lost") throw new TypeError("fetch failed");
      if (broken?.as === "hung") return new Promise<Response>(() => {});
      // Staging menjawab DeviceDispense tanpa id.
      if (url.pathname.endsWith("/DeviceDispense")) return Response.json(resource);
      return Response.json({ ...resource, id });
    }),
  } as const;

  /** Katalog 1001 obat, satu di antaranya sudah tidak berlaku. */
  const drugs = [
    { kfa_code: "93000001", name: "<b>Obat Uji</b> 500 mg Tablet", active: true },
    { kfa_code: "93000002", name: "Obat Lama 10 mg Tablet", active: false },
    { kfa_code: "93000003", name: "Obat Uji 120 mg/5 mL Sirup", active: true },
    ...Array.from({ length: 998 }, (_, index) => ({
      kfa_code: String(93100000 + index),
      name: `Obat Lain ${index}`,
      active: true,
    })),
  ].map((drug) => ({
    ...drug,
    product_template: { kfa_code: "92000001", name: "Obat Umum" },
  }));
  const devices = [{ kfa_code: "83000001", name: "Kursi Roda Uji", active: true }];
  const kfaFetch: FetchLike = async (input, init) => {
    const url = new URL(String(input));
    requests.push({ method: init?.method ?? "GET", path: url.pathname + url.search, body: "" });
    const code = url.searchParams.get("code");
    if (code) {
      if (options.rejectKfaPage) return Response.json({}, { status: 503 });
      const found = [...drugs, ...devices].find((product) => product.kfa_code === code);
      return Response.json({ result: found ? { ...found, ...KFA_DETAIL } : null });
    }
    const page = Number(url.searchParams.get("page"));
    const size = Number(url.searchParams.get("size"));
    if (options.rejectKfaPage && page === options.rejectKfaPage) {
      return Response.json({}, { status: 503 });
    }
    // Seperti staging sungguhan: sebagian halaman besar dijawab kosong tanpa error.
    if (options.emptyKfaPages && size === 1000) {
      return Response.json({ total: 0, items: { data: null } });
    }
    const products = url.searchParams.get("product_type") === "farmasi" ? drugs : devices;
    const data = products.slice((page - 1) * size, page * size);
    return Response.json({ total: products.length, items: { data } });
  };

  const target: StagingTarget = {
    production: false,
    client: createSatuSehatClient(config),
    readClient: createSatuSehatClient({ ...config, validateResponse: false }),
    kfa: createKfaCatalog({
      origin: "https://staging.uji",
      accessToken: async () => "uji",
      fetch: kfaFetch,
      timeoutMs: 5_000,
    }),
    organizationId: "ORG-UJI",
    patientIdentifier: "https://fhir.kemkes.go.id/id/nik|0000000000000001",
    practitionerIdentifier: "https://fhir.kemkes.go.id/id/nik|0000000000000002",
  };
  return { target, requests, stored };
}
