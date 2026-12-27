import {
  LOINC_SYSTEM,
  SNOMED_CT_SYSTEM,
  type EncounterDiagnosis,
  type SatuSehatClient,
} from "@digitalmedika/satusehat";
import type { VisitForm } from "../../../requests/simulator/visitRequest";
import { parseWallClock } from "../../../utils/wallClock";
import type { VisitIdentity } from "../shared/stagingVisit";

export type ClinicalClient = Pick<
  SatuSehatClient,
  | "condition"
  | "familyMemberHistory"
  | "allergyIntolerance"
  | "medicationStatement"
  | "observation"
  | "serviceRequest"
  | "specimen"
  | "diagnosticReport"
  | "procedure"
  | "medicationRequest"
  | "medicationDispense"
  | "medicationAdministration"
  | "questionnaireResponse"
  | "clinicalImpression"
  | "carePlan"
  | "goal"
  | "riskAssessment"
  | "composition"
  | "nutritionOrder"
  | "device"
  | "deviceRequest"
  | "deviceDispense"
  | "deviceUseStatement"
>;

/** Bagian Resume Medis tempat sebuah resource dirujuk. */
export type ResumeSection =
  | "triage"
  | "screening"
  | "screeningTool"
  | "chiefComplaint"
  | "accompanyingComplaint"
  | "pastIllness"
  | "presentIllness"
  | "familyHistory"
  | "allergy"
  | "medicationHistory"
  | "vitalSigns"
  | "headToToe"
  | "psychological"
  | "dailyLiving"
  | "carePlan"
  | "laboratory"
  | "radiology"
  | "rationale"
  | "diagnosis"
  | "risk"
  | "procedure"
  | "visitMedication"
  | "homeMedication"
  | "diet"
  | "education"
  | "dischargeState"
  | "followUp";

/**
 * Mengirim satu resource sebagai satu langkah. Mengembalikan ID-nya, atau "" bila dilewati atau tidak
 * disebut server (staging tidak selalu menyebut ID DeviceDispense).
 */
export type Post = <Payload>(
  label: string,
  resource: string,
  build: () => Payload,
  send: (payload: Payload) => Promise<{ id?: string | undefined }>,
  options?: { skipDuplicate?: boolean; section?: ResumeSection }
) => Promise<string>;

/** Memperbarui resource yang sudah dikirim (PUT), mis. perkembangan tujuan perawatan. */
export type Put = <Payload>(
  label: string,
  resource: string,
  build: () => Payload,
  send: (payload: Payload) => Promise<{ id?: string | undefined }>
) => Promise<void>;

export interface ClinicalContext {
  client: ClinicalClient;
  identity: VisitIdentity;
  form: VisitForm;
  encounterId: string;
  post: Post;
  put: Put;
  /** Resource yang sudah terkirim untuk satu bagian Resume Medis. */
  sent: (section: ResumeSection) => { reference: string }[];
  /** Jam dilayani (ISO). */
  examinedAt: string;
  /** Jam hasil keluar: jam selesai, atau jam dilayani bila belum selesai (ISO). */
  resultAt: string;
}

export interface CareResult {
  chiefComplaintId: string;
  /** Tautan keluhan utama untuk Encounter.diagnosis; dipasang saat kunjungan selesai. */
  chiefComplaint: ((rank: number) => EncounterDiagnosis) | null;
  exam: { vitalIds: string[]; consciousnessId: string; findingIds: string[] };
  /** Observation hasil bacaan radiologi. */
  radiologyIds: string[];
  /** Mengirim perkembangan tujuan perawatan menjelang pulang. */
  updateGoal: () => Promise<void>;
  /** Observation nyeri dan risiko jatuh. */
  screeningIds: string[];
  procedureIds: string[];
  /** ID MedicationRequest: urutan `form.prescriptions`, lalu `form.compounds`. */
  prescriptionIds: string[];
  administrationIds: string[];
  /** ID Device dan DeviceRequest, urutannya sama dengan `form.devices`. */
  devices: { deviceId: string; requestId: string }[];
}

export const KEMKES = "http://sys-ids.kemkes.go.id";
export const TERMINOLOGY = "http://terminology.kemkes.go.id";
export const CLINICAL_TERM = `${TERMINOLOGY}/CodeSystem/clinical-term`;
export const HL7 = "http://terminology.hl7.org/CodeSystem";
export const ICD10 = "http://hl7.org/fhir/sid/icd-10";

export const concept = (system: string, code: string, display: string) => ({
  coding: [{ system, code, display }],
});
/** Kode dari daftar istilah, dengan nama pendek sistemnya. */
const SYSTEMS = { snomed: SNOMED_CT_SYSTEM, loinc: LOINC_SYSTEM, kemkes: CLINICAL_TERM };
export const term = (item: { system: keyof typeof SYSTEMS; code: string; display: string }) =>
  concept(SYSTEMS[item.system], item.code, item.display);
export const snomed = (code: string, display: string) => concept(SNOMED_CT_SYSTEM, code, display);
/** Nomor resmi milik organisasi, mis. http://sys-ids.kemkes.go.id/servicerequest/{org}. */
export const officialNumber = (system: string, value: string) => ({
  system: `${KEMKES}/${system}`,
  use: "official",
  value,
});
/** Teks bebas sebagai narasi Composition; tanda HTML di dalamnya tidak ikut terbaca sebagai tag. */
export function narrative(text: string, status: "generated" | "additional" = "generated") {
  const escaped = text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replace(/\r?\n/g, "<br/>");
  return { status, div: `<div xmlns="http://www.w3.org/1999/xhtml">${escaped}</div>` };
}
/** ID kosong berarti langkahnya dilewati, jadi tidak dirujuk. */
export const linksTo = (resource: string, ids: string[]) =>
  ids.filter(Boolean).map((id) => ({ reference: `${resource}/${id}` }));

/** Identitas yang dirujuk hampir semua resource. */
export type People = Pick<VisitIdentity, "organizationId" | "patient" | "practitioner">;

export function references({ identity, encounterId }: { identity: People; encounterId: string }) {
  const { patient, practitioner, organizationId } = identity;
  return {
    subject: {
      reference: `Patient/${patient.id}`,
      ...(patient.name ? { display: patient.name } : {}),
    },
    encounter: { reference: `Encounter/${encounterId}` },
    practitioner: {
      reference: `Practitioner/${practitioner.id}`,
      ...(practitioner.name ? { display: practitioner.name } : {}),
    },
    organization: { reference: `Organization/${organizationId}` },
  };
}

export function toIso(value: string): string {
  const time = parseWallClock(value);
  if (!time) throw new Error(`Jam "${value}" tidak valid.`);
  return time.toISOString();
}

/** Jam yang boleh kosong. */
export const toIsoOr = (value: string, fallback: string) => (value ? toIso(value) : fallback);

/** Waktu terakhir; jam bawaan tidak boleh mendahului kejadian sebelumnya. */
export const latest = (...times: string[]) =>
  times.reduce((last, time) => (time > last ? time : last));

/** Penyerahan obat dan alkes. Jam siap yang kosong dianggap sama dengan jam diserahkan. */
export function handoverTimes(
  row: { orderedAt: string; preparedAt: string; handedOverAt: string },
  resultAt: string
) {
  const earlier = toIsoOr(row.preparedAt || row.orderedAt, resultAt);
  const whenHandedOver = toIsoOr(row.handedOverAt, latest(resultAt, earlier));
  return { whenPrepared: toIsoOr(row.preparedAt, whenHandedOver), whenHandedOver };
}

/** Alasan permintaan (lab, radiologi, resep, rujukan): diagnosis primer, bila sudah diisi. */
export function reasonFor(form: VisitForm) {
  const diagnosis = form.diagnoses.find((row) => row.primary);
  return diagnosis ? { reasonCode: [concept(ICD10, diagnosis.code, diagnosis.name)] } : {};
}

/** Prosedur puasa sebelum pemeriksaan penunjang; dirujuk di ServiceRequest.supportingInfo. */
export function sendFasting(
  context: ClinicalContext,
  label: string,
  status: "F" | "NF",
  period: { start: string; end: string },
  section: ResumeSection
): Promise<string> {
  const { subject, encounter, practitioner } = references(context);
  return context.post(
    label,
    "Procedure",
    () => ({
      resourceType: "Procedure" as const,
      status: status === "F" ? ("completed" as const) : ("not-done" as const),
      category: concept(TERMINOLOGY, "TK000028", "Diagnostic procedure"),
      code: snomed("792805006", "Fasting"),
      subject,
      encounter,
      performedPeriod: period,
      performer: [{ actor: practitioner }],
    }),
    (payload) => context.client.procedure.create(payload),
    { section }
  );
}
