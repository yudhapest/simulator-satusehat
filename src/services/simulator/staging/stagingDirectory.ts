import { DatabaseSync } from "node:sqlite";
import dayjs from "dayjs";
import createError from "http-errors";
import {
  STAGING_RESOURCES,
  type StagingListQuery,
  type StagingResource,
  type StagingState,
  type StagingSummary,
} from "../../../requests/simulator/stagingRequest";
import type { KfaDetail } from "../../../requests/simulator/kfaRequest";
import { runInBatches } from "../../../utils/runInBatches";
import { describeSatuSehatError } from "../shared/satuSehatErrors";
import type { DirectoryTarget } from "../shared/satuSehatTarget";
import type { KfaProductDetail } from "../shared/kfaCatalog";
import { describeProduct } from "./kfaDetail";
import { TEST_PATIENTS, TEST_PRACTITIONERS } from "./testPeople";

type Row = Record<string, string | number | null>;
type Table = Map<string, Row>;
type Coding = { code?: string; display?: string };
type Concept = { coding?: Coding[]; text?: string };
type Bundle<T> = {
  total?: number;
  link?: { relation?: string }[];
  entry?: { resource?: T }[];
};

/** Kolom tiap tabel; `id` selalu kunci utama. Nama tabelnya sama dengan nama resource FHIR. */
const COLUMNS: Record<StagingResource, string[]> = {
  location: ["name", "code", "status", "type"],
  practitioner: ["name", "encounter_count"],
  patient: ["name", "encounter_count"],
  // `id` pada obat dan alkes adalah kode KFA produknya; template adalah kode umumnya (92 dan 82).
  medication: ["name", "template_code", "template_name", "form", "manufacturer"],
  device: ["name", "template_code", "template_name", "manufacturer"],
  encounter: [
    "registration_number",
    "status",
    "started_at",
    "finished_at",
    "patient_id",
    "practitioner_id",
    "location_id",
  ],
};

const PAGE_SIZE = 100;
const KFA_PAGE_SIZE = 1000;
const PARALLEL = 5;

/**
 * Data yang sudah ada di SATUSEHAT, diambil per jenis lewat tombol Get. SATUSEHAT tidak bisa mendaftar
 * semua pasien dan dokter, jadi diambil dari daftar uji Kemenkes ditambah yang ada di Encounter
 * organisasi ini. Obat dan alkes dari katalog KFA.
 *
 * Hasilnya di SQLite dalam memori: hilang saat aplikasi berhenti, tidak ditulis ke disk.
 */
export class StagingDirectory {
  private db = new DatabaseSync(":memory:");
  private pulled = new Map<StagingResource, Pick<StagingState, "pulledAt" | "notes">>();
  private pulling = new Set<StagingResource>();

  constructor(private staging: DirectoryTarget | null) {
    for (const resource of STAGING_RESOURCES) {
      const columns = COLUMNS[resource].map((name) =>
        name.endsWith("_count") ? `${name} INTEGER` : `${name} TEXT`
      );
      this.db.exec(`CREATE TABLE ${resource} (id TEXT PRIMARY KEY, ${columns.join(", ")})`);
    }
  }

  getSummary(): StagingSummary {
    return Object.fromEntries(
      STAGING_RESOURCES.map((resource) => [resource, this.getState(resource)])
    ) as StagingSummary;
  }

  list({ resource, page, rows, search }: StagingListQuery) {
    // Setiap kata harus ada, urutannya bebas: "paracetamol sirup" menemukan "Paracetamol ... Sirup".
    const keywords = search.toLowerCase().split(/\s+/).filter(Boolean);
    const text = `lower(concat_ws(' ', id, ${COLUMNS[resource].join(", ")}))`;
    const where = ["TRUE", ...keywords.map(() => `instr(${text}, ?) > 0`)].join(" AND ");
    const found = this.db
      .prepare(`SELECT * FROM ${resource} WHERE ${where} ORDER BY rowid LIMIT ? OFFSET ?`)
      .all(...keywords, rows, (page - 1) * rows);
    const count = this.db
      .prepare(`SELECT COUNT(*) AS total FROM ${resource} WHERE ${where}`)
      .get(...keywords);
    return { total: Number(count?.total ?? 0), rows: found as Row[] };
  }

  /** Mengambil ulang satu jenis data. Bagian yang gagal dicatat; yang berhasil tetap ditampilkan. */
  async pull(resource: StagingResource): Promise<StagingState> {
    const staging = this.requireStaging();
    if (this.pulling.has(resource)) {
      throw createError.Conflict("Data ini masih diambil. Tunggu selesai.");
    }
    this.pulling.add(resource);
    try {
      const { table, notes } = await collect(staging, resource);
      this.store(resource, table);
      this.pulled.set(resource, { pulledAt: dayjs().format("YYYY-MM-DD HH:mm:ss"), notes });
      return this.getState(resource);
    } finally {
      this.pulling.delete(resource);
    }
  }

  /** Detail lengkap satu obat atau alkes, selalu dibaca langsung dari KFA. */
  async getProduct(code: string): Promise<KfaDetail> {
    const staging = this.requireStaging();
    let product: KfaProductDetail | null;
    try {
      product = await staging.kfa.getProduct(code);
    } catch (error) {
      throw createError(424, describeSatuSehatError(error, { writing: false }), { cause: error });
    }
    if (!product) throw createError.NotFound(`Kode ${code} tidak ditemukan di KFA.`);
    return { code, name: product.name ?? "", rows: describeProduct(product), raw: product };
  }

  private requireStaging(): DirectoryTarget {
    if (this.staging) return this.staging;
    throw createError.Conflict(
      "Kredensial SATUSEHAT belum diisi. Lengkapi lewat tombol Pengaturan di kanan atas."
    );
  }

  close() {
    this.db.close();
  }

  private getState(resource: StagingResource): StagingState {
    const count = this.db.prepare(`SELECT COUNT(*) AS total FROM ${resource}`).get()?.total;
    const { pulledAt = null, notes = [] } = this.pulled.get(resource) ?? {};
    return { count: Number(count ?? 0), pulledAt, notes };
  }

  private store(resource: StagingResource, table: Table) {
    const columns = COLUMNS[resource];
    this.db.exec("BEGIN");
    try {
      this.db.exec(`DELETE FROM ${resource}`);
      const insert = this.db.prepare(
        `INSERT INTO ${resource} (id, ${columns.join(", ")}) VALUES (?${", ?".repeat(columns.length)})`
      );
      for (const [id, row] of table) {
        insert.run(id, ...columns.map((column) => row[column] ?? null));
      }
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }
}

async function collect(target: DirectoryTarget, resource: StagingResource) {
  const { readClient: directory, organizationId } = target;
  const notes: string[] = [];
  const table: Table = new Map();
  // NIK uji hanya ada di staging. Di produksi, orangnya hanya dari Encounter organisasi ini.
  const testPeople = (first: string, others: string[]) =>
    target.production ? [] : [first, ...others];

  // Balasan tidak divalidasi SDK, jadi semua bagiannya dianggap mungkin tidak ada.
  async function read<T extends { id?: string }>(label: string, search: () => Promise<unknown>) {
    try {
      const bundle = (await search()) as Bundle<T> | null;
      const found = (bundle?.entry ?? []).flatMap(({ resource }) =>
        resource?.id ? [{ ...resource, id: resource.id }] : []
      );
      const more = bundle?.link?.some((link) => link.relation === "next");
      if (more || (bundle?.total ?? 0) > found.length) {
        const all = bundle?.total ?? 0;
        // `total` di staging kadang hanya jumlah data di halaman ini.
        const total = all > found.length ? ` dari ${all}` : "";
        notes.push(`${label}: hanya ${found.length}${total} data pertama yang ditampilkan.`);
      }
      return found;
    } catch (error) {
      notes.push(`${label}: ${describeSatuSehatError(error, { writing: false })}`);
      return [];
    }
  }

  const readEncounters = () =>
    read<EncounterData>("Encounter", () =>
      directory.encounter.search({ "service-provider": organizationId, _count: PAGE_SIZE })
    );

  async function collectPeople(
    identifiers: string[],
    search: (identifier: string) => Promise<PersonData[]>,
    inEncounter: (encounter: EncounterData) => (Reference | undefined)[],
    type: "Patient" | "Practitioner"
  ) {
    const [people, encounters] = await Promise.all([
      runInBatches([...new Set(identifiers)], PARALLEL, search),
      readEncounters(),
    ]);
    for (const { id, name } of people.flat()) {
      if (id) table.set(id, { name: name?.[0]?.text ?? null, encounter_count: 0 });
    }
    for (const encounter of encounters) {
      const names = new Map(
        inEncounter(encounter).map((item) => [referenceId(item, type), item?.display])
      );
      for (const [id, name] of names) tally(table, id, name);
    }
  }

  switch (resource) {
    case "location": {
      const locations = await read<LocationData>("Location", () =>
        directory.location.search({ organization: organizationId, _count: PAGE_SIZE })
      );
      for (const location of locations) {
        table.set(location.id, {
          name: location.name ?? null,
          code: location.identifier?.[0]?.value ?? null,
          status: location.status ?? null,
          type: conceptName(location.physicalType),
        });
      }
      break;
    }
    case "patient":
      await collectPeople(
        testPeople(target.patientIdentifier, TEST_PATIENTS),
        (identifier) => read("Pasien uji", () => directory.patient.search({ identifier })),
        (encounter) => [encounter.subject],
        "Patient"
      );
      break;
    case "practitioner":
      await collectPeople(
        testPeople(target.practitionerIdentifier, TEST_PRACTITIONERS),
        (identifier) => read("Dokter uji", () => directory.practitioner.search({ identifier })),
        (encounter) => (encounter.participant ?? []).map((item) => item.individual),
        "Practitioner"
      );
      break;
    case "encounter":
      for (const encounter of await readEncounters()) {
        table.set(encounter.id, encounterRow(encounter));
      }
      break;
    case "medication":
      await collectProducts("farmasi");
      break;
    case "device":
      await collectProducts("alkes");
      break;
  }
  return { table, notes: [...new Set(notes)] };

  /**
   * Seluruh katalog KFA yang masih berlaku. Server KFA menjawab sebagian halaman besar dengan
   * "0 data" tanpa error, jadi halaman yang kosong diambil ulang dalam ukuran kecil.
   */
  async function collectProducts(type: "farmasi" | "alkes") {
    const label = type === "farmasi" ? "Obat" : "Alkes";
    const received = new Set<string>();
    /** Mengembalikan total menurut server, atau null bila halamannya kosong atau gagal. */
    async function readPage(page: number, size: number) {
      try {
        const { total = 0, items } = await target.kfa.listProducts({ type, page, size });
        for (const product of items?.data ?? []) {
          if (!product.kfa_code) continue;
          received.add(product.kfa_code);
          if (product.active === false) continue;
          table.set(product.kfa_code, {
            name: product.name ?? null,
            template_code: product.product_template?.kfa_code ?? null,
            template_name: product.product_template?.name ?? null,
            form: product.dosage_form?.name ?? null,
            manufacturer: product.manufacturer ?? null,
          });
        }
        return items?.data?.length ? total : null;
      } catch (error) {
        notes.push(`${label}: ${describeSatuSehatError(error, { writing: false })}`);
        return null;
      }
    }

    const total = await readPage(1, PAGE_SIZE);
    if (total === null) {
      if (notes.length === 0) notes.push(`${label}: katalog KFA sedang kosong.`);
      return;
    }
    const pages = numbers(1, Math.ceil(total / KFA_PAGE_SIZE));
    const failed = await runInBatches(pages, PARALLEL, async (page) =>
      (await readPage(page, KFA_PAGE_SIZE)) === null ? page : null
    );
    const split = KFA_PAGE_SIZE / PAGE_SIZE;
    const smallPages = failed
      .flatMap((page) => (page === null ? [] : numbers((page - 1) * split + 1, page * split)))
      .filter((page) => (page - 1) * PAGE_SIZE < total);
    if (smallPages.length) {
      notes.length = 0;
      await runInBatches(smallPages, PARALLEL, (page) => readPage(page, PAGE_SIZE));
    }
    if (received.size < total) {
      notes.push(`${label}: baru ${received.size} dari ${total} data. Tekan Get lagi.`);
    }
  }
}

const numbers = (from: number, to: number) =>
  Array.from({ length: Math.max(0, to - from + 1) }, (_, index) => from + index);

function encounterRow(encounter: EncounterData): Row {
  const practitionerIds = (encounter.participant ?? []).map((item) =>
    referenceId(item.individual, "Practitioner")
  );
  return {
    registration_number: encounter.identifier?.[0]?.value ?? null,
    status: encounter.status ?? null,
    started_at: encounter.period?.start ?? null,
    finished_at: encounter.period?.end ?? null,
    patient_id: referenceId(encounter.subject, "Patient"),
    practitioner_id: practitionerIds.find(Boolean) ?? null,
    location_id: referenceId(encounter.location?.[0]?.location, "Location"),
  };
}

type Reference = { reference?: string; display?: string };
type LocationData = {
  id?: string;
  name?: string;
  status?: string;
  identifier?: { value?: string }[];
  physicalType?: Concept;
};
type PersonData = { id?: string; name?: { text?: string }[] };
type EncounterData = {
  id?: string;
  status?: string;
  identifier?: { value?: string }[];
  period?: { start?: string; end?: string };
  subject?: Reference;
  participant?: { individual?: Reference }[];
  location?: { location?: Reference }[];
};

function tally(table: Table, id: string | null, name: string | undefined | null) {
  if (!id) return;
  const row = table.get(id) ?? { name: null, encounter_count: 0 };
  row.name ??= name ?? null;
  row.encounter_count = Number(row.encounter_count ?? 0) + 1;
  table.set(id, row);
}

function conceptName(concept: Concept | undefined): string | null {
  return concept?.coding?.[0]?.display ?? concept?.text ?? null;
}

/** "Patient/123" atau ".../Patient/123" menjadi "123". */
function referenceId(reference: Reference | undefined, type: string): string | null {
  return reference?.reference?.match(new RegExp(`(?:^|/)${type}/([^/]+)`))?.[1] ?? null;
}
