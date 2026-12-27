import createError from "http-errors";
import type {
  ImagingOrder,
  ImagingStudyResult,
  RadiologyReportBody,
} from "../../../requests/simulator/dicomRequest";
import type { SimulationResult } from "../../../requests/simulator/visitRequest";
import type { HistoryService } from "../history/historyService";
import { inspectReportText } from "../simulation/clinicalRules";
import { KEMKES } from "../simulation/flowContext";
import { sendRadiologyReport } from "../simulation/radiologyFlow";
import { describeSatuSehatError } from "../shared/satuSehatErrors";
import { createStepRunner, StepFailedError } from "../simulation/stepRunner";
import type { StagingTarget } from "../shared/satuSehatTarget";
import { echo, storeTestImage, type DicomDestination } from "./dicomClient";

type Reference = { reference?: string; display?: string };
type Coding = { system?: string; code?: string; display?: string };
/** Bagian ServiceRequest radiologi yang dibaca dari riwayat Kirim. */
type OrderPayload = {
  identifier?: { system?: string; value?: string }[];
  code?: { coding?: Coding[] };
  orderDetail?: { coding?: Coding[] }[];
  subject?: Reference;
  encounter?: Reference;
  requester?: Reference;
  authoredOn?: string;
};
type Order = ImagingOrder & {
  serviceRequestId: string;
  organizationId: string;
  patient: { id: string; name: string };
  practitioner: { id: string; name: string };
  encounterId: string;
  authoredOn: string;
};

const ACCESSION = `${KEMKES}/acsn/`;

/**
 * Uji radiologi dari permintaan sampai hasil bacaan, memakai permintaan yang sudah dikirim ke staging:
 * gambar uji ke DICOM Router → router membuat ImagingStudy → hasil bacaan dikirim menyusul.
 */
export class RadiologyTestService {
  private reporting = false;

  constructor(
    private history: HistoryService,
    private staging: StagingTarget | null,
    private dicom: DicomDestination
  ) {}

  listOrders(): ImagingOrder[] {
    return this.readOrders().map(({ accession, name, code, modality, sentAt }) => ({
      accession,
      name,
      code,
      modality,
      sentAt,
    }));
  }

  async echo() {
    await echo(this.dicom);
    return { message: `${this.dicom.calledAe} menjawab. Sambungan DICOM berfungsi.` };
  }

  /** Gambar buatan dengan identitas pasien uji. Router meneruskannya ke Kemenkes. */
  async storeImage(accession: string) {
    const order = this.getOrder(accession);
    this.requireStaging();
    const { studyUid } = await storeTestImage(this.dicom, {
      accessionNumber: order.accession,
      patientId: order.patient.id,
      patientName: order.patient.name || "PASIEN UJI",
      modality: order.modality,
      description: order.name,
    });
    return {
      message: `Gambar uji diterima ${this.dicom.calledAe}. Tunggu sebentar, lalu tekan Cari ImagingStudy.`,
      studyUid,
    };
  }

  async findStudy(accession: string): Promise<ImagingStudyResult> {
    const { readClient: directory } = this.requireStaging();
    const order = this.getOrder(accession);
    try {
      const identifier = `${ACCESSION}${order.organizationId}|${accession}`;
      const bundle = await directory.imagingStudy.search({ identifier });
      const study = bundle.entry?.find(({ resource }) => resource?.id)?.resource;
      return study?.id
        ? { imagingStudyId: study.id, message: "ImagingStudy ditemukan.", raw: study }
        : {
            imagingStudyId: null,
            message: "ImagingStudy belum ada. Periksa log DICOM Router, lalu coba lagi.",
            raw: null,
          };
    } catch (error) {
      throw createError(424, describeSatuSehatError(error, { writing: false }), { cause: error });
    }
  }

  /** Observation dan DiagnosticReport yang merujuk ImagingStudy. Tersimpan permanen di staging. */
  async sendReport(body: RadiologyReportBody): Promise<SimulationResult> {
    const { client } = this.requireStaging();
    const order = this.getOrder(body.accession);
    if (this.reporting) throw createError.Conflict("Pengiriman lain masih berjalan.");
    this.reporting = true;
    try {
      const problems = inspectReportText(body);
      const { imagingStudyId } = problems.length
        ? { imagingStudyId: null }
        : await this.findStudy(body.accession);
      if (!imagingStudyId) {
        const message = problems.length
          ? "Tidak dikirim: hasil bacaan masih bermasalah."
          : "Tidak dikirim: ImagingStudy belum ada di staging.";
        return this.finish(order, { status: "error", message, problems, steps: [] });
      }

      const entry = (result: SimulationResult) => ({
        kind: "send" as const,
        registrationNumber: order.accession,
        ...result,
      });
      const unfinished = {
        status: "error" as const,
        message: "Terputus sebelum selesai. Periksa dulu di staging sebelum mengirim lagi.",
        problems: [],
      };
      const historyId = this.history.record(entry({ ...unfinished, steps: [] }));
      const { steps, post } = createStepRunner({
        onProgress: (progress) =>
          this.history.saveRecord(historyId, entry({ ...unfinished, steps: progress.steps })),
      });
      const now = new Date().toISOString();
      let failed = false;
      try {
        await sendRadiologyReport(
          {
            client,
            identity: {
              organizationId: order.organizationId,
              patient: order.patient,
              practitioner: order.practitioner,
            },
            encounterId: order.encounterId,
            post,
            examinedAt: order.authoredOn,
            resultAt: now,
          },
          { ...order, ...body, imagingStudyId },
          { serviceRequestId: order.serviceRequestId, number: order.accession }
        );
      } catch (error) {
        if (!(error instanceof StepFailedError)) throw error;
        failed = true;
      }
      const result: SimulationResult = {
        status: failed ? "error" : "success",
        message: failed
          ? "Hasil bacaan gagal dikirim. Lihat langkah yang gagal."
          : "Hasil bacaan tersimpan di staging dan terhubung ke gambarnya.",
        problems: [],
        steps,
      };
      this.history.saveRecord(historyId, entry(result));
      return result;
    } finally {
      this.reporting = false;
    }
  }

  private finish(order: Order, result: SimulationResult) {
    this.history.record({ kind: "send", registrationNumber: order.accession, ...result });
    return result;
  }

  private requireStaging(): StagingTarget {
    if (this.staging) return this.staging;
    throw createError.Conflict(
      "Uji PACS hanya bisa ke staging. Pilih server Staging dan isi kredensialnya di Pengaturan."
    );
  }

  private getOrder(accession: string): Order {
    const order = this.readOrders().find((row) => row.accession === accession);
    if (order) return order;
    throw createError.NotFound("Permintaan radiologi ini tidak ada di riwayat Kirim.");
  }

  private readOrders(): Order[] {
    return this.history.listImagingOrders().flatMap(({ createdAt, resourceId, payload }) => {
      const body = payload as OrderPayload | null;
      const number = body?.identifier?.find(({ system }) => system?.startsWith(ACCESSION));
      const code = body?.code?.coding?.[0];
      if (!body || !number?.value || !code?.code) return [];
      return [
        {
          accession: number.value,
          organizationId: number.system?.slice(ACCESSION.length) ?? "",
          serviceRequestId: resourceId,
          code: code.code,
          name: code.display ?? "",
          modality: body.orderDetail?.[0]?.coding?.[0]?.code ?? "OT",
          sentAt: createdAt,
          patient: person(body.subject),
          practitioner: person(body.requester),
          encounterId: person(body.encounter).id,
          authoredOn: body.authoredOn ?? "",
        },
      ];
    });
  }
}

const person = (reference: Reference | undefined) => ({
  id: reference?.reference?.split("/").at(-1) ?? "",
  name: reference?.display ?? "",
});
