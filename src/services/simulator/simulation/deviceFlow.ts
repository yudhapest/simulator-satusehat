import { KFA_SYSTEM, UCUM_SYSTEM } from "@digitalmedika/satusehat";
import {
  concept,
  handoverTimes,
  toIsoOr,
  latest,
  officialNumber,
  reasonFor,
  references,
  toIso,
  type CareResult,
  type ClinicalContext,
} from "./flowContext";
import type { VisitIdentity } from "../shared/stagingVisit";

/** Stok gudang (SupplyRequest, SupplyDelivery) tidak dibuat karena bukan data kunjungan. */
export async function sendDeviceRequests(context: ClinicalContext): Promise<CareResult["devices"]> {
  const { client, identity, form, post, examinedAt } = context;
  const { subject, encounter, practitioner, organization } = references(context);
  const devices: CareResult["devices"] = [];
  for (const [index, row] of form.devices.entries()) {
    const deviceId = await post(
      `Alkes ${row.code}`,
      "Device",
      () => ({
        resourceType: "Device" as const,
        identifier: deviceIdentifier(identity, "device", index),
        status: "active" as const,
        deviceName: [{ name: row.name, type: "user-friendly-name" as const }],
        type: concept(KFA_SYSTEM, row.code, row.name),
        owner: organization,
        ...(row.lotNumber ? { lotNumber: row.lotNumber } : {}),
        ...(row.serialNumber ? { serialNumber: row.serialNumber } : {}),
        ...(row.manufacturer ? { manufacturer: row.manufacturer } : {}),
      }),
      (payload) => client.device.create(payload)
    );
    const requestId = await post(
      `Permintaan alkes ${row.code}`,
      "DeviceRequest",
      () => ({
        resourceType: "DeviceRequest" as const,
        identifier: deviceIdentifier(identity, "devicerequest", index),
        status: "active" as const,
        intent: "order" as const,
        priority: "routine" as const,
        codeReference: { reference: `Device/${deviceId}`, display: row.name },
        subject,
        encounter,
        authoredOn: toIsoOr(row.orderedAt, examinedAt),
        ...(row.usedFrom ? { occurrencePeriod: usePeriod(row) } : {}),
        requester: practitioner,
        performer: organization,
        ...reasonFor(form),
      }),
      (payload) => client.deviceRequest.create(payload)
    );
    devices.push({ deviceId, requestId });
  }
  return devices;
}

export async function sendDeviceHandovers(
  context: ClinicalContext,
  devices: CareResult["devices"]
) {
  const { client, identity, form, post, resultAt } = context;
  const { subject, encounter, practitioner } = references(context);
  for (const [index, { deviceId, requestId }] of devices.entries()) {
    const row = form.devices[index]!;
    const device = { reference: `Device/${deviceId}`, display: row.name };
    const { usage } = row;
    const note = row.note ? { note: [{ text: row.note }] } : {};
    if (row.dispensed) {
      await post(
        `Penyerahan alkes ${row.code}`,
        "DeviceDispense",
        () => ({
          resourceType: "DeviceDispense" as const,
          identifier: deviceIdentifier(identity, "devicedispense", index),
          basedOn: [{ reference: `DeviceRequest/${requestId}` }],
          status: "completed" as const,
          device,
          subject,
          context: encounter,
          receiver: subject,
          performer: [{ actor: practitioner }],
          quantity: {
            value: Number(row.quantity),
            unit: "piece",
            system: UCUM_SYSTEM,
            code: "{piece}",
          },
          ...handoverTimes(row, resultAt),
          destination: { reference: `Location/${identity.location.id}` },
          ...note,
        }),
        (payload) => client.deviceDispense.create(payload)
      );
    }
    if (usage) {
      await post(
        `Pemakaian alkes ${row.code}`,
        "DeviceUseStatement",
        () => ({
          resourceType: "DeviceUseStatement" as const,
          identifier: deviceIdentifier(identity, "deviceusestatement", index),
          basedOn: [{ reference: `DeviceRequest/${requestId}` }],
          status: usage,
          subject,
          device,
          ...(row.usedFrom ? { timingPeriod: usePeriod(row) } : { timingDateTime: resultAt }),
          recordedOn: latest(resultAt, toIsoOr(row.usedUntil || row.usedFrom, resultAt)),
          source: practitioner,
          ...reasonFor(form),
          ...note,
        }),
        (payload) => client.deviceUseStatement.create(payload)
      );
    }
  }
}

const usePeriod = ({ usedFrom, usedUntil }: { usedFrom: string; usedUntil: string }) => ({
  start: toIso(usedFrom),
  ...(usedUntil ? { end: toIso(usedUntil) } : {}),
});

const deviceIdentifier = (identity: VisitIdentity, kind: string, index: number) => [
  officialNumber(
    `${kind}/${identity.organizationId}`,
    `${identity.registrationNumber}-A${index + 1}`
  ),
];
