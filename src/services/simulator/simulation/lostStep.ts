import { SatuSehatApiError, SatuSehatValidationError } from "@digitalmedika/satusehat";
import type { DirectoryTarget } from "../shared/satuSehatTarget";
import type { PendingStep, SentStep, VisitIdentity } from "../shared/stagingVisit";

type Resource = { id?: string } & Record<string, unknown>;
type Bundle = { entry?: { resource?: Resource }[]; link?: { relation?: string }[] };
type Searcher = { search(query: Record<string, unknown>): Promise<Bundle> };

export type LostStepResult =
  | { state: "found"; entry: SentStep }
  | { state: "absent" }
  /** SATUSEHAT tidak menyediakan pencarian yang bisa memastikannya. */
  | { state: "unknown" };

const PAGE_SIZE = 100;
/** Punya nomor yang dibuat aplikasi ini, jadi pencariannya pasti. */
const BY_IDENTIFIER = new Set(["Encounter", "Specimen", "Device"]);
/** Tidak bisa dicari menurut Encounter, hanya menurut pasien. */
const BY_PATIENT: Record<string, "patient" | "subject"> = {
  AllergyIntolerance: "patient",
  FamilyMemberHistory: "patient",
  Goal: "subject",
  DeviceDispense: "subject",
  DeviceUseStatement: "subject",
};
/** SATUSEHAT menolak pencarian resource ini bila pasiennya tidak disebut. */
const WITH_SUBJECT: Record<string, "encounter" | "context"> = {
  RiskAssessment: "encounter",
  MedicationDispense: "context",
  MedicationAdministration: "context",
  MedicationStatement: "context",
};

/**
 * Mencari langkah yang jawabannya hilang di SATUSEHAT, supaya tidak dikirim dua kali. Data dikenali
 * dari isinya, karena SATUSEHAT menyimpan isi request apa adanya. Error jaringan diteruskan.
 */
export async function findLostStep(
  client: DirectoryTarget["readClient"],
  pending: PendingStep,
  { identity, sent }: { identity: VisitIdentity; sent: SentStep[] }
): Promise<LostStepResult> {
  const query = queryOf(pending, identity, sent);
  const { resource } = pending;
  const searchers = client as unknown as Record<string, Searcher | undefined>;
  const searcher = searchers[resource.charAt(0).toLowerCase() + resource.slice(1)];
  if (!query || !searcher) return { state: "unknown" };

  let bundle: Bundle;
  try {
    bundle = await searcher.search(query);
  } catch (error) {
    if (isUnsupported(error)) return { state: "unknown" };
    throw error;
  }
  const known = new Set(sent.map((row) => row.resourceId));
  const match = (bundle.entry ?? []).find(
    ({ resource: row }) => row?.id && !known.has(row.id) && contains(row, pending.payload)
  )?.resource;
  if (match?.id) {
    const { payload: _payload, ...entry } = pending;
    return { state: "found", entry: { ...entry, resourceId: match.id, found: match } };
  }
  const complete = !bundle.link?.some(({ relation }) => relation === "next");
  return { state: complete ? "absent" : "unknown" };
}

function queryOf({ resource, payload }: PendingStep, identity: VisitIdentity, sent: SentStep[]) {
  if (BY_IDENTIFIER.has(resource)) {
    const { identifier } = payload as { identifier?: { system?: string; value?: string }[] };
    const [first] = identifier ?? [];
    return first?.system && first.value
      ? { identifier: `${first.system}|${first.value}` }
      : undefined;
  }
  const patientId = identity.patient.id;
  const byPatient = BY_PATIENT[resource];
  if (byPatient) return { [byPatient]: patientId, _count: PAGE_SIZE };
  const encounterId = sent.find((row) => row.resource === "Encounter")?.resourceId;
  if (!encounterId) return undefined;
  const field = WITH_SUBJECT[resource];
  return field
    ? { subject: patientId, [field]: encounterId, _count: PAGE_SIZE }
    : { encounter: encounterId, _count: PAGE_SIZE };
}

/** Pencariannya sendiri yang ditolak; mencoba lagi tidak mengubah hasilnya. */
function isUnsupported(error: unknown): boolean {
  if (error instanceof SatuSehatValidationError) return true;
  return error instanceof SatuSehatApiError && [400, 403, 404].includes(error.status);
}

/** true bila semua isi `expected` ada di `actual`. Tambahan dari server, mis. `meta`, diabaikan. */
function contains(actual: unknown, expected: unknown): boolean {
  if (expected === undefined) return true;
  if (Array.isArray(expected)) {
    return (
      Array.isArray(actual) &&
      actual.length === expected.length &&
      expected.every((item, index) => contains(actual[index], item))
    );
  }
  if (typeof expected === "object" && expected !== null) {
    if (typeof actual !== "object" || actual === null) return false;
    const row = actual as Record<string, unknown>;
    return Object.entries(expected).every(([key, value]) => contains(row[key], value));
  }
  return actual === expected;
}
