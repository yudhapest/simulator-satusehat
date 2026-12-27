import { createRequire } from "node:module";
import type * as Dimse from "dcmjs-dimse";
import createError from "http-errors";
import type { Settings } from "../settings/settingsStore";

// Paketnya CommonJS dan tipenya tidak mencantumkan default export.
const dimse = createRequire(import.meta.url)("dcmjs-dimse") as typeof Dimse;
const { Client, Dataset, constants, requests } = dimse;
// Bawaannya menulis setiap paket ke konsol, termasuk nama pasien.
(dimse.log as unknown as { setLevel(level: string): void }).setLevel("silent");

export type DicomDestination = Settings["dicom"];

export interface TestStudy {
  accessionNumber: string;
  patientId: string;
  patientName: string;
  modality: string;
  description: string;
}

const SIZE = 128;

/** C-ECHO: memastikan PACS atau DICOM Router menjawab dan mengenal AE title ini. */
export function echo(destination: DicomDestination): Promise<void> {
  return send(destination, new requests.CEchoRequest());
}

/**
 * C-STORE satu gambar buatan (gradasi abu-abu, bukan gambar pasien). DICOM Router mencocokkannya
 * dengan ServiceRequest lewat accession number, lalu membuat ImagingStudy di SATUSEHAT.
 */
export async function storeTestImage(destination: DicomDestination, study: TestStudy) {
  const studyUid = Dataset.generateDerivedUid();
  await send(destination, new requests.CStoreRequest(createTestImage(study, studyUid)));
  return { studyUid };
}

function createTestImage(study: TestStudy, studyUid: string) {
  const pixels = Uint8Array.from({ length: SIZE * SIZE }, (_, index) => (index % SIZE) * 2);
  const now = new Date();
  const twoDigits = (value: number) => String(value).padStart(2, "0");
  const date = `${now.getFullYear()}${twoDigits(now.getMonth() + 1)}${twoDigits(now.getDate())}`;
  const time = `${twoDigits(now.getHours())}${twoDigits(now.getMinutes())}${twoDigits(now.getSeconds())}`;
  return new Dataset(
    {
      SOPClassUID: constants.StorageClass.SecondaryCaptureImageStorage,
      SOPInstanceUID: Dataset.generateDerivedUid(),
      StudyInstanceUID: studyUid,
      SeriesInstanceUID: Dataset.generateDerivedUid(),
      StudyID: "1",
      SeriesNumber: "1",
      InstanceNumber: "1",
      AccessionNumber: study.accessionNumber,
      PatientID: study.patientId,
      PatientName: study.patientName,
      PatientBirthDate: "",
      PatientSex: "",
      ReferringPhysicianName: "",
      StudyDate: date,
      StudyTime: time,
      SeriesDate: date,
      SeriesTime: time,
      Modality: study.modality,
      ConversionType: "SYN",
      StudyDescription: study.description.slice(0, 64),
      SeriesDescription: "Gambar uji simulator",
      SamplesPerPixel: 1,
      PhotometricInterpretation: "MONOCHROME2",
      Rows: SIZE,
      Columns: SIZE,
      BitsAllocated: 8,
      BitsStored: 8,
      HighBit: 7,
      PixelRepresentation: 0,
      PixelData: [pixels.buffer],
      _vrMap: { PixelData: "OB" },
    },
    constants.TransferSyntax.ExplicitVRLittleEndian
  );
}

function send(destination: DicomDestination, request: Dimse.requests.Request): Promise<void> {
  const { host, port, calledAe, callingAe } = destination;
  if (!host || !calledAe) {
    throw createError.Conflict(
      "Tujuan DICOM belum diisi. Lengkapi alamat dan AE title router di Pengaturan."
    );
  }
  return new Promise((resolve, reject) => {
    const client = new Client();
    let answered = false;
    const fail = (reason: string) =>
      reject(createError.FailedDependency(`${calledAe} di ${host}:${port}: ${reason}`));
    request.on("response", (response: Dimse.responses.Response) => {
      // Jawaban "pending" bukan jawaban akhir.
      if (response.getStatus() === constants.Status.Pending) return;
      answered = true;
      const status = response.getStatus();
      if (status === constants.Status.Success) resolve();
      else fail(`menjawab gagal (status 0x${status.toString(16).padStart(4, "0")}).`);
    });
    client.on("associationRejected", (rejection: { reason?: number } | undefined) =>
      fail(
        `menolak sambungan${rejection?.reason ? ` (alasan ${rejection.reason})` : ""}. Periksa AE title.`
      )
    );
    client.on("networkError", (error: Error) => fail(`tidak bisa dihubungi (${error.message}).`));
    client.on("closed", () => {
      if (!answered) fail("menutup sambungan tanpa menjawab.");
    });
    client.addRequest(request);
    client.send(host, port, callingAe || "SIMULATOR", calledAe, {
      connectTimeout: 10_000,
      associationTimeout: 10_000,
      pduTimeout: 60_000,
    });
  });
}
