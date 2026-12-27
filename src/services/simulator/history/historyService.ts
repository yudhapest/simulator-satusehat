import { chmodSync, mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import dayjs from "dayjs";
import type { HistoryDetail, HistoryRow } from "../../../requests/simulator/historyRequest";
import type {
  FlowStep,
  SimulationResult,
  VisitListQuery,
} from "../../../requests/simulator/visitRequest";
import type { SavedVisit } from "../shared/stagingVisit";

export type HistoryEntry = Omit<HistoryDetail, "id" | "createdAt">;

const ROW_COLUMNS = `id, created_at AS createdAt, kind, registration_number AS registrationNumber, status, message`;

/** Riwayat simulasi di satu berkas SQLite di komputer ini. */
export class HistoryService {
  private db: DatabaseSync;

  constructor(file: string) {
    if (file !== ":memory:") mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
    this.db = new DatabaseSync(file);
    if (file !== ":memory:") chmodSync(file, 0o600);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        created_at TEXT NOT NULL,
        kind TEXT NOT NULL CHECK (kind IN ('check', 'send')),
        registration_number TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('success', 'error')),
        message TEXT NOT NULL,
        detail TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS staging_visit (
        registration_number TEXT PRIMARY KEY,
        data TEXT NOT NULL
      )
    `);
  }

  /** Mencatat satu Lihat Request atau Kirim. Mengembalikan ID catatannya. */
  record(entry: HistoryEntry): number {
    const { lastInsertRowid } = this.db
      .prepare(
        `INSERT INTO history (created_at, kind, registration_number, status, message, detail)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        dayjs().format("YYYY-MM-DD HH:mm:ss"),
        entry.kind,
        entry.registrationNumber,
        entry.status,
        entry.message,
        toDetail(entry)
      );
    return Number(lastInsertRowid);
  }

  /** Memperbarui catatan yang dibuat `record`, selama pengirimannya masih berjalan. */
  saveRecord(id: number, entry: HistoryEntry) {
    this.db
      .prepare("UPDATE history SET status = ?, message = ?, detail = ? WHERE id = ?")
      .run(entry.status, entry.message, toDetail(entry), id);
  }

  /**
   * Menyimpan kemajuan satu pengiriman: catatannya di riwayat dan kunjungannya, sekaligus, supaya
   * keduanya cocok walau aplikasi mati di tengah. `visit` null: belum ada yang tersimpan di staging.
   */
  saveProgress(id: number, entry: HistoryEntry, visit: SavedVisit | null) {
    this.db.exec("BEGIN");
    try {
      this.saveRecord(id, entry);
      if (visit) this.saveStagingVisit(entry.registrationNumber, visit);
      else this.forgetStagingVisit(entry.registrationNumber);
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  list({ page, rows }: { page: number; rows: number }): { total: number; rows: HistoryRow[] } {
    const count = this.db.prepare("SELECT COUNT(*) AS total FROM history").get();
    const found = this.db
      .prepare(`SELECT ${ROW_COLUMNS} FROM history ORDER BY id DESC LIMIT ? OFFSET ?`)
      .all(rows, (page - 1) * rows);
    return { total: Number(count?.total ?? 0), rows: found as unknown as HistoryRow[] };
  }

  find(id: number): HistoryDetail | null {
    const row = this.db.prepare(`SELECT ${ROW_COLUMNS}, detail FROM history WHERE id = ?`).get(id);
    if (!row) return null;
    const { detail, ...rest } = row as unknown as HistoryRow & { detail: string };
    return {
      ...rest,
      ...(JSON.parse(detail) as Pick<SimulationResult, "problems" | "steps">),
    };
  }

  /** Kunjungan yang sudah ada di staging, beserta identitas ujinya. */
  getStagingVisit(registrationNumber: string): SavedVisit | null {
    const row = this.db
      .prepare("SELECT data FROM staging_visit WHERE registration_number = ?")
      .get(registrationNumber);
    return row ? (JSON.parse(String(row.data)) as SavedVisit) : null;
  }

  /**
   * Kunjungan yang sudah ada di staging, nomor registrasi terbaru paling atas. `from` dan `to`
   * menyaring tanggal terakhir dikirim.
   */
  listStagingVisits({ from, to }: VisitListQuery = {}): {
    registrationNumber: string;
    sentAt: string;
    visit: SavedVisit;
  }[] {
    const rows = this.db
      .prepare(
        `SELECT registration_number AS registrationNumber, data, sent.at AS sentAt
         FROM staging_visit
         LEFT JOIN (
           SELECT registration_number AS number, MAX(created_at) AS at
           FROM history WHERE kind = 'send' GROUP BY registration_number
         ) AS sent ON sent.number = registration_number
         WHERE (:from IS NULL OR SUBSTR(sent.at, 1, 10) >= :from)
           AND (:to IS NULL OR SUBSTR(sent.at, 1, 10) <= :to)
         ORDER BY registration_number GLOB 'P[0-9]*' DESC, registration_number DESC`
      )
      .all({ from: from ?? null, to: to ?? null }) as unknown as {
      registrationNumber: string;
      data: string;
      sentAt: string | null;
    }[];
    return rows.map(({ registrationNumber, data, sentAt }) => ({
      registrationNumber,
      sentAt: sentAt ?? "",
      visit: JSON.parse(data) as SavedVisit,
    }));
  }

  /**
   * Request yang pernah dikirim untuk satu kunjungan beserta response-nya, dari yang terlama,
   * termasuk yang gagal. `stagingNumber` adalah nomor ujinya, yang tertulis di Encounter. Langkah yang dilewati karena sudah terkirim tidak diulang.
   */
  listExchanges(registrationNumber: string, stagingNumber: string): FlowStep[] {
    const rows = this.db
      .prepare(
        `SELECT created_at AS sentAt, detail FROM history
         WHERE kind = 'send' AND registration_number = :registrationNumber
           AND id >= (
             SELECT MIN(id) FROM history
             WHERE kind = 'send' AND registration_number = :registrationNumber
               AND instr(detail, :stagingNumber) > 0
           )
         ORDER BY id`
      )
      .all({ registrationNumber, stagingNumber }) as unknown as {
      sentAt: string;
      detail: string;
    }[];
    return rows.flatMap(({ sentAt, detail }) =>
      (JSON.parse(detail) as Pick<SimulationResult, "steps">).steps
        .filter((step) => step.state !== "sent")
        .map((step) => ({ ...step, sentAt }))
    );
  }

  /**
   * Urutan tertinggi nomor registrasi berawalan `prefix` yang pernah dikirim; 0 bila belum ada.
   * Dibaca dari riwayat, jadi nomor kunjungan yang sudah dihapus dari daftar tidak dipakai ulang.
   * Urutan dibandingkan sebagai angka supaya tetap benar setelah melewati 9999.
   */
  getLastSequence(prefix: string): number {
    const row = this.db
      .prepare(
        `SELECT MAX(CAST(SUBSTR(registration_number, ?) AS INTEGER)) AS last
         FROM history
         WHERE kind = 'send' AND registration_number GLOB ?
           AND SUBSTR(registration_number, ?) NOT GLOB '*[^0-9]*'`
      )
      .get(prefix.length + 1, `${prefix}[0-9]*`, prefix.length + 1);
    return Number(row?.last ?? 0);
  }

  saveStagingVisit(registrationNumber: string, visit: SavedVisit) {
    this.db
      .prepare("INSERT OR REPLACE INTO staging_visit (registration_number, data) VALUES (?, ?)")
      .run(registrationNumber, JSON.stringify(visit));
  }

  /** Hanya catatan di komputer ini; data di staging tidak berubah. */
  forgetStagingVisit(registrationNumber: string) {
    this.db
      .prepare("DELETE FROM staging_visit WHERE registration_number = ?")
      .run(registrationNumber);
  }

  /** ServiceRequest radiologi (punya accession number) yang tersimpan di staging, dari yang terbaru. */
  listImagingOrders(limit = 50) {
    const rows = this.db
      .prepare(
        `SELECT created_at AS createdAt,
                json_extract(step.value, '$.resourceId') AS resourceId,
                json_extract(step.value, '$.payload') AS payload
         FROM history, json_each(history.detail, '$.steps') AS step
         WHERE kind = 'send'
           AND json_extract(step.value, '$.resource') = 'ServiceRequest'
           AND json_extract(step.value, '$.resourceId') IS NOT NULL
           AND instr(step.value, '/acsn/') > 0
         ORDER BY history.id DESC
         LIMIT ?`
      )
      .all(limit) as unknown as {
      createdAt: string;
      resourceId: string;
      payload: string;
    }[];
    // Kunjungan yang dilanjutkan menyebut permintaan yang sama lagi; yang terbaru yang dipakai.
    const latest = new Map(rows.toReversed().map((row) => [row.resourceId, row]));
    return [...latest.values()]
      .toSorted((a, b) => rows.indexOf(a) - rows.indexOf(b))
      .map((row) => ({ ...row, payload: JSON.parse(row.payload) as unknown }));
  }

  close() {
    this.db.close();
  }
}

/**
 * Request dan response hasil Periksa memuat identitas pasien asli, jadi isinya tidak disimpan (hanya
 * masalah dan nama langkahnya). JSON hasil Kirim memakai identitas uji dan disimpan lengkap.
 */
function toDetail({ kind, problems, steps }: HistoryEntry): string {
  const kept =
    kind === "send" ? steps : steps.map((step) => ({ ...step, payload: null, response: null }));
  return JSON.stringify({ problems, steps: kept });
}
