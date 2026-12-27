import {
  createAnamnesisBuilder,
  createPhysicalExamBuilder,
  KFA_SYSTEM,
  SNOMED_CT_SYSTEM,
} from "@digitalmedika/satusehat";
import { usesKfa } from "./clinicalRules";
import {
  toIsoOr,
  officialNumber,
  references,
  type CareResult,
  type ClinicalContext,
} from "./flowContext";

/** Keluhan, riwayat, alergi, dan obat yang sudah dipakai sebelum berkunjung. */
export async function sendAnamnesis(
  context: ClinicalContext
): Promise<Pick<CareResult, "chiefComplaint" | "chiefComplaintId">> {
  const { client, identity, form, post, examinedAt } = context;
  const { subject, encounter, practitioner } = references(context);
  const anamnesis = createAnamnesisBuilder({
    subject,
    encounter,
    recorder: practitioner,
    recordedDate: examinedAt,
  });
  const coding = (row: { code: string; name: string }) => ({ code: row.code, display: row.name });

  const detail = (row: { onsetAt: string; note: string }) => ({
    ...(row.onsetAt ? { onsetDateTime: toIsoOr(row.onsetAt, examinedAt) } : {}),
    ...(row.note ? { note: row.note } : {}),
  });

  let chiefComplaint: CareResult["chiefComplaint"] = null;
  let chiefComplaintId = "";
  const complaints = form.complaints.toSorted(
    (a, b) => Number(b.type === "chief") - Number(a.type === "chief")
  );
  for (const row of complaints) {
    const chief = row.type === "chief";
    const id = await post(
      `Keluhan ${chief ? "utama" : "penyerta"} ${row.code}`,
      "Condition",
      () =>
        chief
          ? anamnesis.buildChiefComplaint({
              code: coding(row),
              clinicalStatus: "active",
              ...detail(row),
            })
          : anamnesis.buildAccompanyingComplaint({
              code: coding(row),
              clinicalStatus: "active",
              ...detail(row),
            }),
      (payload) => client.condition.create(payload),
      { section: chief ? "chiefComplaint" : "accompanyingComplaint" }
    );
    if (!chief) continue;
    chiefComplaintId = id;
    chiefComplaint = (rank) => anamnesis.buildChiefComplaintDiagnosis(id, rank);
  }

  for (const row of form.histories) {
    if (row.type === "family") {
      // Melekat pada pasien, dan pasien uji dipakai berulang: yang sudah ada tidak dianggap gagal.
      await post(
        `Riwayat keluarga ${row.code}`,
        "FamilyMemberHistory",
        () =>
          anamnesis.buildFamilyHistory({
            date: examinedAt,
            conditions: [{ code: coding(row), ...(row.note ? { onsetString: row.note } : {}) }],
          }),
        (payload) => client.familyMemberHistory.create(payload),
        { skipDuplicate: true, section: "familyHistory" }
      );
      continue;
    }
    const clinicalStatus = row.type === "personal-active" ? "active" : "inactive";
    await post(
      `Riwayat penyakit ${row.code}`,
      "Condition",
      () => anamnesis.buildPersonalHistory({ code: coding(row), clinicalStatus, ...detail(row) }),
      (payload) => client.condition.create(payload),
      { section: clinicalStatus === "active" ? "presentIllness" : "pastIllness" }
    );
  }

  for (const [index, row] of form.allergies.entries()) {
    await post(
      `Alergi ${row.code}`,
      "AllergyIntolerance",
      () => {
        const allergy = anamnesis.buildAllergy({
          category: [row.category],
          verificationStatus: "confirmed",
          code: { ...coding(row), system: usesKfa(row.category) ? KFA_SYSTEM : SNOMED_CT_SYSTEM },
          // Staging baru menerima reaksi berupa teks (RuleNumber 11149).
          ...(row.reaction ? { reaction: [{ manifestation: [{ text: row.reaction }] }] } : {}),
        });
        const number = `${identity.registrationNumber}-AL${index + 1}`;
        return {
          ...allergy,
          identifier: [officialNumber(`allergy/${identity.organizationId}`, number)],
          code: { ...allergy.code, text: row.name },
        };
      },
      (payload) => client.allergyIntolerance.create(payload),
      // Melekat pada pasien, dan pasien uji dipakai berulang: yang sudah ada tidak dianggap gagal.
      { skipDuplicate: true, section: "allergy" }
    );
  }

  for (const row of form.medicationHistories) {
    await post(
      `Riwayat pengobatan ${row.code}`,
      "MedicationStatement",
      () =>
        anamnesis.buildMedicationHistory({
          medication: { kfa: { code: row.code, display: row.name } },
          status: row.status,
          dateAsserted: examinedAt,
          ...(row.category ? { category: row.category } : {}),
          ...(row.dosage ? { dosage: [{ text: row.dosage }] } : {}),
          ...(row.takenAt ? { effectiveDateTime: toIsoOr(row.takenAt, examinedAt) } : {}),
          ...(row.note ? { note: row.note } : {}),
        }),
      (payload) => client.medicationStatement.create(payload),
      { section: "medicationHistory" }
    );
  }
  return { chiefComplaint, chiefComplaintId };
}

export async function sendExam(context: ClinicalContext): Promise<CareResult["exam"]> {
  const { client, form, post, examinedAt } = context;
  const { subject, encounter, practitioner } = references(context);
  const exam = createPhysicalExamBuilder({
    subject,
    encounter,
    performer: practitioner,
    effectiveDateTime: examinedAt,
  });
  const result: CareResult["exam"] = { vitalIds: [], consciousnessId: "", findingIds: [] };
  const send = (
    label: string,
    build: () => ReturnType<typeof exam.buildMeasurement>,
    section: "vitalSigns" | "headToToe" = "vitalSigns"
  ) => post(label, "Observation", build, (body) => client.observation.create(body), { section });

  for (const [label, measurement, value] of [
    ["Denyut nadi", "denyut-jantung", form.heartRate],
    ["Pernapasan", "pernapasan", form.respiratoryRate],
    ["Sistolik", "sistole", form.systolic],
    ["Diastolik", "diastole", form.diastolic],
    ["Suhu tubuh", "suhu-tubuh", form.temperature],
    ["Tinggi badan", "tinggi-badan", form.height],
    ["Berat badan", "berat-badan", form.weight],
    ["Luas permukaan tubuh", "luas-permukaan-tubuh", form.bodySurfaceArea],
  ] as const) {
    if (!value) continue;
    const id = await send(label, () => exam.buildMeasurement(measurement, Number(value)));
    result.vitalIds.push(id);
  }
  const { consciousness } = form;
  if (consciousness) {
    result.consciousnessId = await send("Kesadaran", () => exam.buildConsciousness(consciousness));
  }
  for (const { site, finding } of form.examFindings) {
    result.findingIds.push(
      await send(`Pemeriksaan ${site}`, () => exam.buildHeadToToe(site, finding), "headToToe")
    );
  }
  return result;
}
