import { createHash } from "node:crypto";
import type { FlowStep } from "../../../requests/simulator/visitRequest";
import type { Post, Put, ResumeSection } from "./flowContext";
import { recordExchange, type HttpExchange } from "../shared/httpExchange";
import {
  describeSatuSehatError,
  getStoredId,
  isDuplicate,
  isUncertain,
} from "../shared/satuSehatErrors";
import type { PendingStep, SentStep, StepInfo } from "../shared/stagingVisit";

/** Langkah gagal; alasannya sudah dicatat di `steps`. */
export class StepFailedError extends Error {}

type Sent = { id?: string | undefined };

/** Sampai mana pengirimannya. Cukup untuk melanjutkan bila aplikasi mati saat itu juga. */
export interface FlowProgress {
  steps: FlowStep[];
  ledger: SentStep[];
  /** Data baru yang jawabannya belum diterima. */
  pending: PendingStep | null;
}

interface StepRunnerOptions {
  previous?: SentStep[];
  /** Memperbarui resource yang sudah ada (PUT). */
  update?: (resource: string, id: string, body: unknown) => Promise<Sent>;
  onProgress?: ((progress: FlowProgress) => void) | undefined;
}

const FOUND =
  "Jawaban pengiriman sebelumnya hilang. Datanya ditemukan di staging, jadi tidak dikirim lagi.";

const fingerprintOf = (body: unknown) =>
  createHash("sha256").update(JSON.stringify(body)).digest("hex");

/**
 * Menjalankan langkah satu per satu sambil mencatat request dan response-nya. Langkah di
 * `previous` yang isinya sama dilewati, dan yang isinya berubah dikirim sebagai PUT.
 */
export function createStepRunner({ previous = [], update, onProgress }: StepRunnerOptions = {}) {
  const steps: FlowStep[] = [];
  const sections = new Map<ResumeSection, { reference: string }[]>();
  const remaining = [...previous];
  const ledger: SentStep[] = [];
  let pending: PendingStep | null = null;
  /** Langkah Encounter lama yang isinya berubah; ikut tersimpan pada PUT Encounter berikutnya. */
  let changedEncounter: { entry: SentStep; fingerprint: string }[] = [];

  function takePrevious({ label, method, resource }: StepInfo, fingerprint: string) {
    // Satu kunjungan hanya punya satu Encounter, walau sebutan langkah pertamanya berubah.
    const created = resource === "Encounter" && method === "POST";
    const matches = remaining.filter(
      (row) =>
        (created || row.label === label) && row.method === method && row.resource === resource
    );
    const match = matches.find((row) => row.fingerprint === fingerprint) ?? matches[0];
    if (match) remaining.splice(remaining.indexOf(match), 1);
    return match;
  }

  /** Tahap yang dihapus dari form, mis. pindah ruang; hilang begitu Encounter dikirim ulang. */
  const isEncounterStep = (row: SentStep) => row.resource === "Encounter";
  function dropEncounterSteps() {
    remaining.splice(0, remaining.length, ...remaining.filter((row) => !isEncounterStep(row)));
  }

  const getLedger = () => [...ledger, ...remaining];
  const reportProgress = () => onProgress?.({ steps, ledger: getLedger(), pending });

  async function step<Payload>(
    info: StepInfo,
    build: () => Payload,
    send: (payload: Payload) => Promise<Sent>,
    { skipDuplicate = false, forget = false } = {}
  ): Promise<string> {
    let body: Payload;
    let fingerprint: string;
    try {
      body = build();
      fingerprint = fingerprintOf(body);
    } catch (error) {
      steps.push({
        ...info,
        state: "new",
        payload: undefined,
        ok: false,
        message: describeSatuSehatError(error),
      });
      reportProgress();
      throw new StepFailedError();
    }

    const isEncounter = info.resource === "Encounter";
    const match = forget ? undefined : takePrevious(info, fingerprint);
    if (match && (match.fingerprint === fingerprint || isEncounter)) {
      return keepPrevious(info, body, match, fingerprint);
    }

    const existingId = info.method === "POST" ? match?.resourceId : undefined;
    const shown: StepInfo = existingId ? { ...info, method: "PUT" } : info;
    const status = isEncounter ? (body as { status?: string }).status : undefined;
    const entry = { ...info, fingerprint, ...(status ? { encounterStatus: status } : {}) };
    const exchange: HttpExchange = {};
    // Yang ditampilkan adalah isi yang benar-benar dikirim, bukan isi sebelum divalidasi SDK.
    const sent = (): FlowStep => ({
      ...shown,
      state: match ? "update" : "new",
      payload: exchange.request ?? body,
      url: exchange.url,
      httpStatus: exchange.status,
      response: exchange.response,
      ok: true,
    });
    const fail = (message: string): never => {
      steps.push({ ...sent(), ok: false, message });
      reportProgress();
      throw new StepFailedError();
    };

    // Dicatat sebelum berangkat. PUT aman diulang, jadi hanya data baru yang perlu dicari lagi.
    if (info.method === "POST" && !existingId) {
      pending = { ...entry, payload: body };
      reportProgress();
    }
    let id: string | undefined;
    try {
      ({ id } = await recordExchange(exchange, () =>
        existingId && update
          ? update(info.resource, existingId, { ...body, id: existingId })
          : send(body)
      ));
    } catch (error) {
      if (skipDuplicate && isDuplicate(error)) {
        pending = null;
        const message = "Dilewati: data yang sama sudah ada di staging untuk pasien uji ini.";
        steps.push({ ...sent(), skipped: true, message });
        reportProgress();
        return "";
      }
      if (match) ledger.push(match);
      const reason = describeSatuSehatError(error);
      if (!pending) return fail(reason);
      const storedId = getStoredId(error);
      if (storedId) ledger.push({ ...entry, resourceId: storedId });
      // Tanpa alamat berarti request-nya belum berangkat, mis. token ditolak.
      if (storedId || !exchange.url || !isUncertain(error)) {
        pending = null;
        return fail(reason);
      }
      pending = { ...pending, payload: exchange.request ?? body };
      return fail(onProgress ? `${reason} Kirim berikutnya memeriksanya dulu di staging.` : reason);
    }

    pending = null;
    const resourceId = existingId ?? id ?? "";
    steps.push({ ...sent(), ...(resourceId ? { resourceId } : {}) });
    if (isEncounter) {
      for (const row of changedEncounter) row.entry.fingerprint = row.fingerprint;
      changedEncounter = [];
      if (forget) dropEncounterSteps();
    }
    if (!forget) ledger.push({ ...entry, resourceId });
    reportProgress();
    return resourceId;
  }

  /** Langkah yang sudah tersimpan tidak dikirim lagi. */
  function keepPrevious(info: StepInfo, body: unknown, match: SentStep, fingerprint: string) {
    const { found, ...entry } = match;
    // Tahap Encounter tidak diulang; perubahannya dikirim sekali dengan isi terbaru.
    if (entry.fingerprint !== fingerprint) changedEncounter.push({ entry, fingerprint });
    ledger.push(entry);
    const { resourceId } = entry;
    steps.push({
      ...info,
      payload: body,
      ok: true,
      ...(found ? { state: "found", response: found, message: FOUND } : { state: "sent" }),
      ...(resourceId ? { resourceId } : {}),
    });
    return resourceId;
  }

  const sent = (section: ResumeSection) => sections.get(section) ?? [];

  const post: Post = async (label, resource, build, send, { section, ...options } = {}) => {
    const id = await step({ label, method: "POST", resource }, build, send, options);
    if (section && id) {
      sections.set(section, [...sent(section), { reference: `${resource}/${id}` }]);
    }
    return id;
  };

  const put: Put = async (label, resource, build, send) => {
    await step({ label, method: "PUT", resource }, build, send);
  };

  return {
    steps,
    step,
    post,
    put,
    sent,
    hasChangedEncounter: () => changedEncounter.length > 0 || remaining.some(isEncounterStep),
    /** Semua yang tersimpan di staging, termasuk yang belum terlewati saat berhenti di tengah. */
    ledger: getLedger,
    /** Sudah terkirim, tetapi tidak ada lagi di form. */
    leftovers: () => remaining.map((row) => row.label),
  };
}
