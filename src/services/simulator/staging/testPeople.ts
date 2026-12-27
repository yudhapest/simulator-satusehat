/**
 * NIK karangan yang disediakan Kemenkes khusus untuk staging. Hanya ini yang dicari ke server;
 * NIK orang sungguhan tidak boleh ditambahkan.
 * https://satusehat.kemkes.go.id/platform/docs/id/fhir/resources/patient/
 * https://satusehat.kemkes.go.id/platform/docs/id/fhir/resources/practitioner/
 */
const nik = (value: string) => `https://fhir.kemkes.go.id/id/nik|${value}`;

export const TEST_PATIENTS = [
  "9271060312000001",
  "9204014804000002",
  "9104224509000003",
  "9104223107000004",
  "9104224606000005",
  "9104025209000006",
  "9201076001000007",
  "9201394901000008",
  "9201076407000009",
  "9210060207000010",
].map(nik);

export const TEST_PRACTITIONERS = [
  "7209061211900001",
  "3322071302900002",
  "3171071609900003",
  "3207192310600004",
  "6408130207800005",
  "3217040109800006",
  "3519111703800007",
  "5271002009700008",
  "3313096403900009",
  "3578083008700010",
].map(nik);
