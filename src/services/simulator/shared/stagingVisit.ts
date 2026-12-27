import type { FlowStep, VisitForm, VisitType } from "../../../requests/simulator/visitRequest";

/** Siapa dan di mana. Periksa memakai isi form; Kirim memakai data uji staging. */
export interface VisitIdentity {
  organizationId: string;
  registrationNumber: string;
  patient: { id: string; name: string };
  practitioner: { id: string; name: string };
  location: { id: string; name: string };
  /** Ruang tujuan setiap pindah ruang, urutannya sama dengan `form.moves`. */
  moves: { id: string; name: string }[];
  /** Tempat menunggu kamar; hanya dipakai bila form menyebut tempat menunggu. */
  waitingLocation: { id: string; name: string };
  /** Dokter pengganti atau rawat bersama, urutannya sama dengan `form.doctors`. */
  doctors: { id: string; name: string }[];
}

export type StepInfo = Pick<FlowStep, "label" | "method" | "resource">;

/** Langkah yang sudah tersimpan di staging, dipakai supaya Kirim berikutnya hanya mengirim yang baru. */
export interface SentStep extends StepInfo {
  resourceId: string;
  /** Sidik isi request; berbeda berarti datanya diubah di form. */
  fingerprint: string;
  /** Status Encounter setelah langkah ini. */
  encounterStatus?: string;
  /** Isi di staging, bila langkah ini baru ditemukan lagi setelah jawabannya hilang. */
  found?: unknown;
}

/** Data baru yang dikirim tetapi jawabannya belum diterima: bisa sudah tersimpan, bisa belum. */
export interface PendingStep extends Omit<SentStep, "resourceId" | "found"> {
  payload: unknown;
}

export interface SavedVisit {
  visitType: VisitType;
  /** Identitas uji yang dipakai sejak pengiriman pertama. */
  identity: VisitIdentity;
  sent: SentStep[];
  pending?: PendingStep | null;
  /** Isi form saat dikirim, dengan identitas uji. Kosong pada kunjungan yang dikirim versi lama. */
  form?: VisitForm;
}
