import createError from "http-errors";
import {
  VISIT_STATUSES,
  visitFormSchema,
  type FlowStep,
  type Problem,
  type SimulationResult,
  type StagingVisit,
  type VisitForm,
  type VisitListQuery,
  type VisitRow,
} from "../../../requests/simulator/visitRequest";
import type { HistoryService } from "../history/historyService";
import { inspectClinical, inspectLeakedIdentity } from "./clinicalRules";
import type { StagingTarget } from "../shared/satuSehatTarget";
import { createDryRunClient } from "./dryRunClient";
import { describeSatuSehatError } from "../shared/satuSehatErrors";
import type { PendingStep, SavedVisit, VisitIdentity } from "../shared/stagingVisit";
import { findLostStep } from "./lostStep";
import { nextRegistrationNumber, registrationNumberPrefix } from "./registrationNumber";
import { resolveStagingIdentity, StagingIdentityMissingError } from "./stagingIdentity";
import type { FlowProgress } from "./stepRunner";
import { runVisitFlow, type VisitFlowResult } from "./visitFlow";
import { inspectIdentity, inspectVisit } from "./visitRules";

/** Pengisi ID yang kosong saat Periksa, supaya bagian lain tetap ikut diperiksa. */
const MISSING_ID = "BELUM-ADA";

interface SendPlan {
  form: VisitForm;
  identity: VisitIdentity;
  /** null: kunjungan baru. */
  saved: SavedVisit | null;
  problems: Problem[];
}

export class SimulationService {
  private sending = false;

  constructor(
    private history: HistoryService,
    /** null: staging belum diatur atau servernya produksi, hanya Periksa yang tersedia. */
    private staging: StagingTarget | null,
    private options: { organizationId?: string | undefined } = {}
  ) {}

  /** Memeriksa data tanpa mengirim apa pun. */
  async check(form: VisitForm): Promise<SimulationResult> {
    const saved = this.getSavedVisit(form.registrationNumber);
    const visitProblems = [...inspectContinuation(form, saved), ...inspectContent(form)];
    const problems = [...inspectIdentity(form), ...visitProblems];
    const flow = hasError(visitProblems)
      ? { steps: [], failed: false }
      : await this.preview(form, saved);

    const ok = !hasError(problems) && !flow.failed;
    return this.finishWithExchanges("check", form, {
      status: ok ? "success" : "error",
      message: ok
        ? `Data lengkap dan sesuai aturan SATUSEHAT. ${countStates(flow.steps)} Belum ada yang dikirim.`
        : "Data belum siap dikirim. Perbaiki masalah di bawah. Tidak ada yang dikirim.",
      problems,
      steps: flow.steps,
    });
  }

  /** Mengirim ke staging Kemenkes dengan identitas uji. Data staging tidak bisa dihapus. */
  async send(form: VisitForm): Promise<SimulationResult> {
    if (!this.staging) {
      throw createError.Conflict(
        "Kirim hanya bisa ke staging. Pilih server Staging dan isi kredensialnya di Pengaturan."
      );
    }
    if (this.sending) throw createError.Conflict("Pengiriman lain masih berjalan. Tunggu selesai.");

    let saved = this.getSavedVisit(form.registrationNumber);
    const problems = [...inspectContinuation(form, saved), ...inspectContent(form)];
    if (hasError(problems)) {
      return this.finish("send", form, {
        status: "error",
        message: "Tidak dikirim: data kunjungan masih bermasalah.",
        problems,
        steps: [],
      });
    }

    this.sending = true;
    try {
      let identity: VisitIdentity;
      try {
        identity = await resolveStagingIdentity(this.staging, {
          moves: form.moves.length,
          doctors: form.doctors.length,
        });
      } catch (error) {
        const reason =
          error instanceof StagingIdentityMissingError
            ? error.message
            : describeSatuSehatError(error, { writing: false });
        return this.finish("send", form, {
          status: "error",
          message: `Tidak dikirim: ${reason}`,
          problems,
          steps: [],
        });
      }

      // Organisasi atau pasien uji diganti di Pengaturan: Encounter lama tidak bisa dilanjutkan.
      if (saved && !isSameTestIdentity(saved.identity, identity)) saved = null;
      if (saved) identity = continueIdentity(saved.identity, identity);
      const pending = saved?.pending;
      if (saved && pending) {
        try {
          const lost = await this.findPending(this.staging, saved, pending);
          saved = lost.saved;
          problems.push(...lost.problems);
        } catch (error) {
          const reason = describeSatuSehatError(error, { writing: false });
          return this.finish("send", form, {
            status: "error",
            message: `Tidak dikirim: belum bisa memeriksa apakah "${pending.label}" sudah tersimpan. ${reason} Coba lagi nanti.`,
            problems,
            steps: [],
          });
        }
      }
      return await this.sendSteps(this.staging, { form, identity, saved, problems });
    } finally {
      this.sending = false;
    }
  }

  /** Mengirim langkah demi langkah. Kemajuannya disimpan sebelum dan sesudah setiap request. */
  private async sendSteps(
    staging: StagingTarget,
    { form, identity, saved, problems }: SendPlan
  ): Promise<SimulationResult> {
    const { registrationNumber, visitType } = form;
    const storedForm = withIdentity(form, identity);
    let result: SimulationResult = {
      status: "error",
      message: "Terputus sebelum selesai. Buka kunjungannya, lalu Kirim lagi untuk melanjutkan.",
      problems,
      steps: [],
    };
    const entry = () => ({ kind: "send" as const, registrationNumber, ...result });
    const historyId = this.history.record(entry());
    let visit: SavedVisit | null = saved;
    const onProgress = ({ steps, ledger: sent, pending }: FlowProgress) => {
      result = { ...result, steps };
      visit =
        sent.length || pending ? { visitType, identity, sent, pending, form: storedForm } : null;
      this.history.saveProgress(historyId, entry(), visit);
    };

    const flow = await runVisitFlow(staging.client, identity, form, {
      previous: saved?.sent ?? [],
      onProgress,
    });
    // Form dan tahap Encounter bisa berubah tanpa ada request baru.
    onProgress({ ...flow, pending: getPending(visit) });
    result = {
      status: flow.failed ? "error" : "success",
      message: describeOutcome(flow, saved),
      problems: [...problems, ...describeLeftovers(flow.leftovers)],
      steps: flow.steps,
    };
    this.history.saveRecord(historyId, entry());
    return this.mergeExchanges(registrationNumber, result);
  }

  /** Mencari langkah yang jawabannya hilang, lalu mencatatnya sebagai terkirim bila sudah ada. */
  private async findPending(staging: StagingTarget, saved: SavedVisit, pending: PendingStep) {
    const lost = await findLostStep(staging.readClient, pending, saved);
    const problems: Problem[] = [];
    if (lost.state === "unknown") {
      const message = `Pengiriman "${pending.label}" sebelumnya terputus dan SATUSEHAT tidak bisa memastikan apakah sudah tersimpan, jadi dikirim lagi. Datanya mungkin ada dua di staging.`;
      problems.push({ field: "status", level: "warning", message });
    }
    const sent = lost.state === "found" ? [...saved.sent, lost.entry] : saved.sent;
    return { saved: { ...saved, sent, pending: null }, problems };
  }

  /** Kunjungan yang sudah ada di staging, atau null bila belum pernah dikirim. */
  getStagingVisit(registrationNumber: string): StagingVisit | null {
    const saved = this.getSavedVisit(registrationNumber);
    return saved && describeVisit(saved);
  }

  /** Kunjungan yang sudah dikirim dari komputer ini, menurut tanggal terakhir dikirim. */
  listStagingVisits(query: VisitListQuery = {}): VisitRow[] {
    if (!this.staging) return [];
    return this.history
      .listStagingVisits(query)
      .flatMap(({ registrationNumber, sentAt, visit }) => {
        const described = describeVisit(visit);
        return described
          ? [{ registrationNumber, sentAt, visitType: visit.visitType, ...described }]
          : [];
      });
  }

  /** Semua request kunjungan ini yang pernah dikirim ke staging, beserta response-nya. */
  listExchanges(registrationNumber: string): FlowStep[] {
    const saved = this.getSavedVisit(registrationNumber);
    if (!saved) return [];
    return this.history.listExchanges(registrationNumber, saved.identity.registrationNumber);
  }

  /** Nomor untuk kunjungan baru hari ini. Nomor baru terpakai setelah kunjungannya dikirim. */
  getNextRegistrationNumber(now = new Date()): string {
    const prefix = registrationNumberPrefix(now);
    return nextRegistrationNumber(prefix, this.history.getLastSequence(prefix));
  }

  /** Isi form kunjungan yang sudah dikirim, dengan identitas uji; null bila belum pernah dikirim. */
  getSavedForm(registrationNumber: string): { form: VisitForm; complete: boolean } | null {
    const saved = this.getSavedVisit(registrationNumber);
    if (!saved) return null;
    const { form, visitType, identity } = saved;
    const empty = visitFormSchema.parse({
      ...{ registrationNumber, visitType, status: stagingStatus(saved) },
      ...{ patientName: "", patientIhsNumber: "", doctorName: "", practitionerId: "" },
      ...{ locationName: "", locationId: "", dischargeDisposition: "home" },
      ...{ arrivedAt: "", inProgressAt: "", finishedAt: "", diagnoses: [] },
    });
    const { form: filled, complete } = restoreForm(form, empty);
    return { form: withIdentity(filled, identity), complete };
  }

  /** Menghapus kunjungan dari daftar di komputer ini. Yang sudah ada di staging tidak berubah. */
  deleteVisit(registrationNumber: string) {
    if (this.sending) throw createError.Conflict("Pengiriman masih berjalan. Tunggu selesai.");
    this.history.forgetStagingVisit(registrationNumber);
  }

  private getSavedVisit(registrationNumber: string) {
    return this.staging ? this.history.getStagingVisit(registrationNumber) : null;
  }

  /**
   * Request memakai data form. Yang sudah terkirim ditandai dengan menjalankan alur yang sama sekali
   * lagi memakai identitas uji kunjungan itu, karena isinya dibandingkan dengan yang ada di staging.
   */
  private async preview(form: VisitForm, saved: SavedVisit | null) {
    const flow = await runVisitFlow(createDryRunClient(), this.getFormIdentity(form), form);
    if (!saved || flow.failed) return flow;
    const identity = continueIdentity(saved.identity, this.getFormIdentity(form));
    const plan = await runVisitFlow(createDryRunClient(), identity, form, {
      previous: saved.sent,
    });
    if (plan.failed) return plan;
    const steps = plan.steps.map((step, index): FlowStep => {
      const { payload = step.payload } = flow.steps[index] ?? {};
      return { ...step, payload };
    });
    return { ...flow, steps };
  }

  private finish(kind: "check" | "send", form: VisitForm, result: SimulationResult) {
    this.history.record({ kind, registrationNumber: form.registrationNumber, ...result });
    return result;
  }

  /** Riwayat mencatat hasilnya apa adanya; response lama hanya ditambahkan untuk ditampilkan. */
  private finishWithExchanges(kind: "check" | "send", form: VisitForm, result: SimulationResult) {
    return this.mergeExchanges(form.registrationNumber, this.finish(kind, form, result));
  }

  private mergeExchanges(registrationNumber: string, result: SimulationResult): SimulationResult {
    const exchanges = this.listExchanges(registrationNumber);
    return { ...result, steps: result.steps.map((step) => withExchange(step, exchanges)) };
  }

  private getFormIdentity(form: VisitForm): VisitIdentity {
    return {
      organizationId: this.options.organizationId ?? "ORGANISASI-CONTOH",
      registrationNumber: form.registrationNumber,
      patient: { id: form.patientIhsNumber || MISSING_ID, name: form.patientName },
      practitioner: { id: form.practitionerId || MISSING_ID, name: form.doctorName },
      location: { id: form.locationId || MISSING_ID, name: form.locationName },
      moves: form.moves.map((row) => ({
        id: row.locationId || MISSING_ID,
        name: row.locationName,
      })),
      waitingLocation: { id: form.waitingLocationId || MISSING_ID, name: form.waitingLocationName },
      doctors: form.doctors.map((row) => ({
        id: row.practitionerId || MISSING_ID,
        name: row.doctorName,
      })),
    };
  }
}

/**
 * Langkah yang sudah terkirim menampilkan request dan response aslinya. Encounter dikirim berkali-kali
 * dengan ID yang sama, jadi dicocokkan juga menurut tahapnya.
 */
function withExchange(step: FlowStep, exchanges: FlowStep[]): FlowStep {
  if (step.state !== "sent") return step;
  const exchange = exchanges.findLast((row) => {
    if (!row.ok || row.resource !== step.resource) return false;
    if ((row.resourceId ?? "") !== (step.resourceId ?? "")) return false;
    if (step.resource === "Encounter") {
      return row.method === step.method && (step.method === "POST" || row.label === step.label);
    }
    return Boolean(step.resourceId) || row.label === step.label;
  });
  if (!exchange) return step;
  const { method, payload, url, httpStatus, response, sentAt } = exchange;
  return { ...step, method, payload, url, httpStatus, response, sentAt };
}

/** Isi yang dikirim: berlaku untuk Lihat Request maupun Kirim. */
function inspectContent(form: VisitForm): Problem[] {
  return [...inspectVisit(form), ...inspectClinical(form), ...inspectLeakedIdentity(form)];
}

function hasError(problems: Problem[]): boolean {
  return problems.some((problem) => problem.level === "error");
}

/**
 * Isi form yang disimpan versi lama aplikasi bisa tidak cocok lagi dengan skemanya. Isian yang tidak
 * cocok dikosongkan, supaya sisanya tetap bisa dibuka.
 */
function restoreForm(form: VisitForm | undefined, empty: VisitForm) {
  if (!form) return { form: empty, complete: false };
  // Isian yang ditambahkan setelah kunjungan ini disimpan memakai bawaan skema.
  const merged: Record<string, unknown> = { ...empty, ...form };
  const whole = visitFormSchema.safeParse(merged);
  if (whole.success) return { form: whole.data, complete: true };
  for (const { path } of whole.error.issues) {
    const name = String(path[0]);
    merged[name] = empty[name as keyof VisitForm];
  }
  return { form: visitFormSchema.safeParse(merged).data ?? empty, complete: false };
}

const getPending = (visit: SavedVisit | null) => visit?.pending ?? null;

/** Kesimpulan satu pengiriman, untuk layar dan riwayat. */
function describeOutcome({ steps, failed }: VisitFlowResult, saved: SavedVisit | null): string {
  const skipped = steps.filter((step) => step.skipped).length;
  const stored = steps.filter(
    ({ ok, state, skipped: isSkipped }) => ok && !isSkipped && state !== "sent" && state !== "found"
  ).length;
  if (failed) {
    return `Berhenti di langkah ${steps.length}. ${stored} langkah sebelumnya sudah tersimpan di staging.`;
  }
  if (stored === 0) return "Tidak ada yang baru. Semua data ini sudah ada di staging.";
  const summary = saved?.sent.length
    ? `${stored} langkah baru tersimpan di Encounter yang sama.`
    : `Semua ${stored} langkah tersimpan di staging dengan identitas uji.`;
  return skipped ? `${summary} ${skipped} dilewati karena sudah ada.` : summary;
}

/** Mengganti identitas di form dengan identitas uji, supaya yang diketik pengguna tidak ikut disimpan. */
function withIdentity(form: VisitForm, identity: VisitIdentity): VisitForm {
  const { patient, practitioner, location, waitingLocation } = identity;
  const waiting = form.waitingLocationName || form.waitingLocationId;
  return {
    ...form,
    patientName: patient.name,
    patientIhsNumber: patient.id,
    doctorName: practitioner.name,
    practitionerId: practitioner.id,
    locationName: location.name,
    locationId: location.id,
    waitingLocationName: waiting ? waitingLocation.name : "",
    waitingLocationId: waiting ? waitingLocation.id : "",
    moves: form.moves.map((row, index) => ({
      ...row,
      locationName: identity.moves[index]?.name ?? "",
      locationId: identity.moves[index]?.id ?? "",
    })),
    doctors: form.doctors.map((row, index) => ({
      ...row,
      doctorName: identity.doctors[index]?.name ?? "",
      practitionerId: identity.doctors[index]?.id ?? "",
    })),
  };
}

function describeVisit(saved: SavedVisit): StagingVisit | null {
  const encounterId = saved.sent.find((row) => row.resource === "Encounter")?.resourceId ?? "";
  const pending = saved.pending?.label ?? null;
  if (!encounterId && !pending) return null;
  const count = new Set(saved.sent.map((row) => `${row.resource}/${row.resourceId}`)).size;
  return { encounterId, status: stagingStatus(saved), count, pending };
}

const STATUS_TEXT = { arrived: "Datang", "in-progress": "Dilayani", finished: "Selesai" };

function stagingStatus({ sent }: SavedVisit): VisitForm["status"] {
  const reached = new Set(sent.map((row) => row.encounterStatus));
  return VISIT_STATUSES.findLast((status) => reached.has(status)) ?? "arrived";
}

/** Encounter di staging hanya bisa maju, dan jenisnya tetap. */
function inspectContinuation(form: VisitForm, saved: SavedVisit | null): Problem[] {
  if (!saved) return [];
  const status = stagingStatus(saved);
  const problems: Problem[] = [];
  const hint = "Untuk memulai dari awal, tekan Kunjungan Baru.";
  if (VISIT_STATUSES.indexOf(form.status) < VISIT_STATUSES.indexOf(status)) {
    const message = `Encounter ini di staging sudah ${STATUS_TEXT[status]}, jadi Status tidak bisa mundur ke ${STATUS_TEXT[form.status]}. ${hint}`;
    problems.push({ field: "status", level: "error", message });
  }
  if (form.visitType !== saved.visitType) {
    const message = `Jenis pasien tidak bisa diubah setelah Encounter dibuat. ${hint}`;
    problems.push({ field: "visitType", level: "error", message });
  }
  return problems;
}

const describeLeftovers = (labels: string[]): Problem[] =>
  labels.map((label) => ({
    field: "status",
    level: "warning",
    message: `${label} sudah dihapus dari form, tetapi tetap ada di staging karena tidak bisa dihapus.`,
  }));

function countStates(steps: FlowStep[]): string {
  const count = (...states: FlowStep["state"][]) =>
    steps.filter((step) => states.includes(step.state)).length;
  const [added, changed, sent] = [count("new"), count("update"), count("sent", "found")];
  if (sent > 0 && added + changed === 0) return "Semua sudah ada di staging, tidak ada yang baru.";
  return `${[
    `${added} request baru`,
    ...(changed ? [`${changed} perubahan`] : []),
    ...(sent ? [`${sent} sudah terkirim`] : []),
  ].join(", ")}.`;
}

const isSameTestIdentity = (saved: VisitIdentity, current: VisitIdentity) =>
  saved.organizationId === current.organizationId &&
  saved.patient.id === current.patient.id &&
  saved.practitioner.id === current.practitioner.id;

/** Identitas pengiriman pertama dipertahankan; ruang dan dokter tambahan memakai yang baru. */
const continueIdentity = (saved: VisitIdentity, current: VisitIdentity): VisitIdentity => ({
  ...saved,
  moves: current.moves.map((row, index) => saved.moves[index] ?? row),
  doctors: current.doctors.map((row, index) => saved.doctors[index] ?? row),
});
