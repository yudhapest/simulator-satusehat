import { randomBytes } from "node:crypto";
import dayjs from "dayjs";
import type { StagingTarget } from "../shared/satuSehatTarget";
import type { VisitIdentity } from "../shared/stagingVisit";

export class StagingIdentityMissingError extends Error {}

/**
 * Identitas pengganti untuk Kirim ke Staging: pasien, dokter, lokasi, dan nomor registrasi uji.
 * Tidak satu pun diambil dari form, supaya identitas pasien asli tidak pernah keluar.
 */
export async function resolveStagingIdentity(
  target: StagingTarget,
  { moves = 0, doctors = 0 } = {}
): Promise<VisitIdentity> {
  const { client, organizationId } = target;
  const [patients, practitioners, locations] = await Promise.all([
    client.patient.search({ identifier: target.patientIdentifier }),
    client.practitioner.search({ identifier: target.practitionerIdentifier }),
    client.location.search({ organization: organizationId }),
  ]);
  const patient = patients.entry?.[0]?.resource;
  const practitioner = practitioners.entry?.[0]?.resource;
  const rooms = (locations.entry ?? []).flatMap(({ resource }) =>
    resource?.id ? [{ id: resource.id, name: resource.name ?? "" }] : []
  );
  const [location] = rooms;

  if (!patient?.id) throw new StagingIdentityMissingError("Pasien uji tidak ditemukan di staging.");
  if (!practitioner?.id)
    throw new StagingIdentityMissingError("Dokter uji tidak ditemukan di staging.");
  if (!location) {
    throw new StagingIdentityMissingError("Belum ada Location untuk organisasi ini di staging.");
  }
  return {
    organizationId,
    registrationNumber: `SIM-${dayjs().format("YYYYMMDDHHmmss")}-${randomBytes(2).toString("hex")}`,
    patient: { id: patient.id, name: patient.name?.[0]?.text ?? "" },
    practitioner: { id: practitioner.id, name: practitioner.name?.[0]?.text ?? "" },
    location,
    // Setiap pindah ruang memakai Location uji berikutnya, lalu kembali ke yang pertama.
    moves: Array.from({ length: moves }, (_, index) => {
      return rooms[(index + 1) % rooms.length] ?? location;
    }),
    waitingLocation: rooms.at(-1) ?? location,
    // Hanya ada satu dokter uji, jadi pengganti dan rawat bersama memakai dokter yang sama.
    doctors: Array.from({ length: doctors }, () => ({
      id: practitioner.id ?? "",
      name: practitioner.name?.[0]?.text ?? "",
    })),
  };
}
