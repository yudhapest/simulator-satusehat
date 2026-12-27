import type { SettingsTarget } from "../../../requests/simulator/settingsRequest";
import { echo } from "../dicom/dicomClient";
import { IcdService } from "../icd/icdService";
import { describeSatuSehatError } from "../shared/satuSehatErrors";
import { createSatuSehatTargets, createTokenProvider } from "../shared/satuSehatTarget";
import type { Settings } from "./settingsStore";

type TestResult = { ok: boolean; message: string };

const errorReason = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Mencoba satu sambungan memakai isi layar Pengaturan yang belum disimpan. Hanya membaca. */
export async function testConnection(
  target: SettingsTarget,
  settings: Settings
): Promise<TestResult> {
  return { satusehat: testSatuSehat, icd: testIcd, dicom: testDicom }[target]();

  async function testSatuSehat(): Promise<TestResult> {
    const { environment } = settings.satusehat;
    const { clientId, clientSecret, organizationId } = settings.satusehat[environment];
    const name = environment === "production" ? "produksi" : "staging";
    const { directory } = createSatuSehatTargets(settings.satusehat, {
      patientIdentifier: "",
      practitionerIdentifier: "",
    });
    if (!directory) {
      return { ok: false, message: `Client ID, secret, dan Organization ID ${name} wajib diisi.` };
    }
    try {
      await createTokenProvider(environment, clientId, clientSecret)();
    } catch (error) {
      return { ok: false, message: `Kunci ${name} ditolak. ${describeReadError(error)}` };
    }
    try {
      await directory.readClient.location.search({ organization: organizationId, _count: 1 });
    } catch (error) {
      return {
        ok: false,
        message: `Kuncinya diterima, tetapi data organisasi tidak bisa dibaca. ${describeReadError(error)}`,
      };
    }
    return { ok: true, message: `Terhubung ke SATUSEHAT ${name}.` };
  }

  async function testIcd(): Promise<TestResult> {
    const { clientId, clientSecret } = settings.icd;
    if (!clientId || !clientSecret) {
      return { ok: false, message: "Client ID dan client secret WHO wajib diisi." };
    }
    try {
      await new IcdService({ clientId, clientSecret }).ping();
      return { ok: true, message: "Terhubung ke WHO ICD API." };
    } catch (error) {
      return { ok: false, message: errorReason(error) };
    }
  }

  async function testDicom(): Promise<TestResult> {
    try {
      await echo(settings.dicom);
      return { ok: true, message: `${settings.dicom.calledAe} menjawab C-ECHO.` };
    } catch (error) {
      return { ok: false, message: errorReason(error) };
    }
  }
}

const describeReadError = (error: unknown) => describeSatuSehatError(error, { writing: false });
