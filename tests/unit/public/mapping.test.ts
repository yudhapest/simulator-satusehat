/**
 * Unit: public/mapping.js
 * Cakupan: kelengkapan terhadap skema form, kecocokan dengan request yang dibuat, dan kode di
 * keterangan.
 * Di luar cakupan: tampilannya di layar (e2e).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import vm from "node:vm";
import { visitFormSchema, type VisitForm } from "../../../src/requests/simulator/visitRequest";
import { createDryRunClient } from "../../../src/services/simulator/simulation/dryRunClient";
import { runVisitFlow } from "../../../src/services/simulator/simulation/visitFlow";
import { fullForms, identityOf } from "../../support/fixtures/fullForms";

type Target = { note: string; paths: string[] };
type Row = Record<string, unknown>;
type Requests = { resource: string; payload: unknown; values: Map<string, string> }[];

const page = { App: {} as { mapping?: Record<string, Target | Record<string, Target>> } };
vm.runInNewContext(readFileSync("public/mapping.js", "utf8"), { window: page });
const mapping = page.App.mapping!;
const isTarget = (entry: Target | Record<string, Target>): entry is Target =>
  Array.isArray((entry as Target).paths);

/** Setiap isian: "systolic", atau "labOrders.code" untuk kolom tabel. */
const targets = Object.entries(mapping).flatMap(([field, entry]): [string, Target][] =>
  isTarget(entry)
    ? [[field, entry]]
    : Object.entries(entry).map(([column, target]) => [`${field}.${column}`, target])
);

function values(payload: unknown): Map<string, string> {
  const found = new Map<string, unknown[]>();
  const walk = (value: unknown, path: string) => {
    if (Array.isArray(value)) value.forEach((item) => walk(item, path));
    else if (value && typeof value === "object") {
      for (const [key, item] of Object.entries(value)) walk(item, path ? `${path}.${key}` : key);
    } else found.set(path, [...(found.get(path) ?? []), value]);
  };
  walk(payload, "");
  return new Map([...found].map(([path, list]) => [path, JSON.stringify(list)]));
}

async function run(form: VisitForm): Promise<Requests | null> {
  try {
    const { steps, failed } = await runVisitFlow(createDryRunClient(), identityOf(form), form);
    if (failed) return null;
    return steps.map(({ resource, payload }) => ({ resource, payload, values: values(payload) }));
  } catch {
    return null;
  }
}

/** Isi satu field di semua request, mis. "Observation.valueQuantity.value". */
function read(requests: Requests, target: string) {
  const [resource, ...path] = target.split(".");
  return requests
    .filter((request) => request.resource === resource)
    .map((request) => request.values.get(path.join(".")) ?? "")
    .join("|");
}

const shape = visitFormSchema.shape as unknown as Record<string, { safeParse(v: unknown): Parsed }>;
type Parsed = { success: boolean };
const filled = (value: unknown) => value !== undefined && value !== "" && !isEmptyList(value);
const isEmptyList = (value: unknown) => Array.isArray(value) && value.length === 0;

/** Isi lain untuk isian ini: pilihan skema, geser jam atau angka, atau teks yang berbeda. */
const OTHERS = [
  ...["", "no", "yes", "asap", "Uji", "89.51", "J00", "718-8", "49727003", "LA15969-1", "93001020"],
  ...[
    "finished",
    "in-progress",
    "igd",
    "rajal",
    "returning",
    "unknown",
    "food",
    "family",
    "stopped",
  ],
  ...["inactive", "NF", "IMM", "396540005", "128553008", "119364003", "CT", "277132007", "echo"],
  ...["aadvice", "mobil", "urgent", "emergensi", "merah", "outp", "3", "titip-rawat", "88", "SPRF"],
  ...["cough.1", "1402001", "improving", "710770006", "accompanying", "medication", "inpatient"],
  ...["kepala", "1.2", "CAP", "R", "311501008", "continuous", "AC", "EP", "BS019", "g", "H", "d"],
  ...["wong-baker", "humpty-dumpty", "300202002", "77386006", "order", "exclude", "nutrient"],
  ...["complication", "description", "164889003", "65872000", "268910001", "11429006", "active"],
  ...["LA32283-6", "LA32300-8", "LA11864-8", "provisional", "referral-outpatient", "wound"],
];
function others(value: unknown): unknown[] {
  if (typeof value === "boolean") return [!value];
  if (Array.isArray(value)) return [["84635008"]];
  const text = String(value);
  if (/^\d{4}-\d\d-\d\d/.test(text)) {
    return [text.replace(/\d$/, (digit) => String((Number(digit) + 1) % 10))];
  }
  if (/^\d+(\.\d+)?$/.test(text)) return [String(Number(text) + 1), ...OTHERS];
  if (/^[0-9a-f-]{36}$/.test(text)) return [text.replace(/^./, "9")];
  return [`${text} lain`, ...OTHERS];
}

/** Form yang sama dengan satu isian diganti; pada tabel, setiap baris yang terisi dicoba. */
function variants(form: VisitForm, name: string): VisitForm[] {
  const [field, column] = name.split(".") as [keyof VisitForm & string, string?];
  const accept = (value: unknown) =>
    shape[field]!.safeParse(value).success ? [{ ...form, [field]: value } as VisitForm] : [];
  if (!column) {
    const current = form[field];
    if (!filled(current)) return [];
    return others(current)
      .filter((value) => value !== current)
      .flatMap(accept);
  }
  const rows = form[field] as unknown as Row[];
  return rows.flatMap((row, index) =>
    filled(row[column])
      ? others(row[column])
          .filter((value) => value !== row[column])
          .flatMap((value) => accept(rows.with(index, { ...row, [column]: value })))
      : []
  );
}

/** Pertanyaannya selalu dikirim semua, jadi field-nya ada tetapi isinya tidak pernah berubah. */
const FIXED = ["prescriptionReview.question"];

describe("mapping isian ke field FHIR", () => {
  // Happy Path: isian baru tanpa mapping tidak boleh lolos diam-diam.
  it("harus menyebut setiap isian dan kolom di skema, tidak lebih", () => {
    const expected = Object.entries(visitFormSchema.shape).flatMap(([field, schema]) => {
      // Baris kosong ditolak dengan menyebut semua kolomnya yang wajib; nama kolom diambil dari sana.
      let inner = schema as unknown as { def: { innerType?: unknown; element?: unknown } };
      while (inner.def.innerType) inner = inner.def.innerType as typeof inner;
      const row = inner.def.element as { shape?: object } | undefined;
      return row?.shape ? Object.keys(row.shape).map((column) => `${field}.${column}`) : [field];
    });
    assert.deepEqual(targets.map(([name]) => name).toSorted(), expected.toSorted());
  });

  // Happy Path: mapping dipakai merancang SIMRS, jadi harus sama dengan request sebenarnya.
  it("harus sesuai dengan field yang berubah saat isiannya diubah", async () => {
    const forms = fullForms();
    const bases = await Promise.all(forms.map(run));
    const wrong: string[] = [];
    for (const [name, { paths }] of targets) {
      const missing = new Set(paths);
      for (const [index, form] of forms.entries()) {
        const base = bases[index];
        assert.ok(base, "form contoh harus lolos");
        if (FIXED.includes(name)) paths.forEach((path) => read(base, path) && missing.delete(path));
        for (const variant of variants(form, name)) {
          if (missing.size === 0) break;
          const changed = await run(variant);
          if (!changed) continue;
          for (const path of missing) {
            if (read(base, path) !== read(changed, path)) missing.delete(path);
          }
        }
      }
      if (missing.size) wrong.push(`${name}: ${[...missing].join(", ")}`);
    }
    assert.deepEqual(wrong, []);
  });

  // Edge Case: kode di keterangan bisa tertinggal saat kode di alur diganti.
  it("harus menyebut kode yang memang dikirim di resource itu", async () => {
    const requests = (await Promise.all(fullForms().map(run))).flatMap((list) => list ?? []);
    const wrong = targets.flatMap(([name, { note, paths }]) => {
      const codes = note.match(/\b(\d+-\d|[A-Z]{2}\d{6}|\d{8,}|Q\d{4})\b/g) ?? [];
      const sent = requests
        .filter(({ resource }) => paths.some((path) => path.startsWith(`${resource}.`)))
        .map(({ payload }) => JSON.stringify(payload));
      return codes
        .filter((code) => !sent.some((json) => json.includes(code)))
        .map((code) => `${name}: ${code}`);
    });
    assert.deepEqual(wrong, []);
  });
});
