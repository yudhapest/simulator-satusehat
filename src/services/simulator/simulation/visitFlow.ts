import {
  createEncounterBuilder,
  createEncounterClass,
  createEncounterDiagnosisUse,
  createEncounterDischargeDisposition,
  createEncounterHospitalization,
  createEncounterIdentifier,
  createEncounterLocation,
  createEncounterParticipant,
  createEncounterReasonCode,
  createEncounterServiceProviderReference,
  HL7_SERVICE_TYPE_SYSTEM,
  type ConditionCreateInput,
  type EncounterBuilder,
  type EncounterLocationInput,
  UCUM_SYSTEM,
  type SatuSehatClient,
} from "@digitalmedika/satusehat";
import { SERVICE_TYPES } from "../../../requests/simulator/assessmentTerms";
import type { FlowStep, VisitForm } from "../../../requests/simulator/visitRequest";
import { sendRationale, sendRisk } from "./assessmentFlow";
import { sendCare } from "./clinicalFlow";
import { sendDischarge } from "./dischargeFlow";
import { sendTriage, sendTriageDocument, type TriageResult } from "./emergencyFlow";
import {
  concept,
  HL7,
  ICD10,
  toIsoOr,
  linksTo,
  references,
  toIso,
  type ClinicalClient,
  type ClinicalContext,
} from "./flowContext";
import { sendResume } from "./resumeFlow";
import type { SentStep, VisitIdentity } from "../shared/stagingVisit";
import { createStepRunner, StepFailedError, type FlowProgress } from "./stepRunner";

export type VisitFlowClient = ClinicalClient & Pick<SatuSehatClient, "encounter">;

export interface VisitFlowResult {
  steps: FlowStep[];
  failed: boolean;
  /** Semua yang sudah tersimpan, untuk melanjutkan kunjungan ini nanti. */
  ledger: SentStep[];
  /** Label data yang pernah terkirim tetapi sudah dihapus dari form. */
  leftovers: string[];
}

/** Data alur per jenis kunjungan, sesuai panduan Resume Medis masing-masing. */
const PRESETS = { rajal: "outpatient", igd: "emergency", ranap: "inpatient" } as const;
/** DD: diagnosis pulang; AD: diagnosis masuk, dipakai panduan IGD. */
const DIAGNOSIS_USE = { rajal: "DD", igd: "AD", ranap: "DD" } as const;
const DEAD_ON_ARRIVAL = "63238001";
const DEATH_SERVICE = "85";
const EXTENSION = "https://fhir.kemkes.go.id/r4/StructureDefinition";

/**
 * Mengirim kunjungan seperti SIMRS mengirimnya secara bertahap:
 * - rajal: arrived → in-progress → data klinis → diagnosis → data pulang → finished
 * - IGD: arrived → triaged → data triase → in-progress → … (bisa pindah ke observasi) → finished
 * - ranap: planned (bila menunggu kamar) → in-progress → … (bisa pindah ruang) → finished
 *
 * Periksa dan Kirim ke Staging memakai fungsi yang sama, hanya beda client dan identitas, sehingga
 * yang lolos pemeriksaan sama bentuknya dengan yang dikirim. Berhenti di langkah pertama yang gagal.
 */
export async function runVisitFlow(
  client: VisitFlowClient,
  identity: VisitIdentity,
  form: VisitForm,
  {
    previous = [],
    onProgress,
  }: {
    /** Yang sudah tersimpan di staging untuk kunjungan ini; kosong berarti kunjungan baru. */
    previous?: SentStep[];
    /** Dipanggil sebelum dan sesudah setiap request, untuk mencatat sampai mana pengirimannya. */
    onProgress?: (progress: FlowProgress) => void;
  } = {}
): Promise<VisitFlowResult> {
  const runner = createStepRunner({ previous, update: updaterOf(client), onProgress });
  const { steps, step, post, put, sent } = runner;
  const buildResult = (failed: boolean) => ({
    steps,
    failed,
    ledger: runner.ledger(),
    leftovers: failed ? [] : runner.leftovers(),
  });

  try {
    const { visitType, status } = form;
    const waiting = visitType === "ranap" && (status === "arrived" || form.arrivedAt !== "");
    const direct = visitType === "ranap" && !waiting;
    let builder!: EncounterBuilder;
    const encounterId = await step(
      {
        label: waiting ? "Menunggu kamar" : direct ? "Masuk rawat inap" : "Daftar kunjungan",
        method: "POST",
        resource: "Encounter",
      },
      () => {
        const start = toIso(direct ? form.inProgressAt : form.arrivedAt);
        const first = waiting ? "planned" : direct ? "in-progress" : "arrived";
        builder = startEncounter(identity, form, first, start);
        return builder.build();
      },
      (payload) => client.encounter.create(payload)
    );
    const update = (label: string, change: () => void, options = {}) =>
      step(
        { label, method: "PUT", resource: "Encounter" },
        () => {
          change();
          return { ...builder.build(), id: encounterId };
        },
        (payload) => client.encounter.update({ id: encounterId, body: payload }),
        options
      );
    /** Tahap lama yang isinya berubah (mis. jam datang dibetulkan) dikirim sekali di akhir. */
    const complete = async () => {
      if (runner.hasChangedEncounter()) {
        await update("Perubahan kunjungan", () => {}, { forget: true });
      }
      return buildResult(false);
    };
    if (status === "arrived") return await complete();

    let triage: TriageResult | undefined;
    if (visitType === "igd") {
      await update("Triase", () => builder.advanceStatus("triaged", toIso(form.triagedAt)));
      triage = await sendTriage({ client, identity, form, encounterId, post });
    }
    const examinedAt = toIso(form.inProgressAt);
    if (waiting) {
      await update("Masuk rawat inap", () => enterWard(builder, identity, form, examinedAt));
    } else if (!direct) {
      await update("Mulai dilayani", () => builder.advanceStatus("in-progress", examinedAt));
    }

    const resultAt = status === "finished" ? toIso(form.finishedAt) : examinedAt;
    const context: ClinicalContext = {
      client,
      identity,
      form,
      encounterId,
      post,
      put,
      sent,
      examinedAt,
      resultAt,
    };
    const care = await sendCare(context);
    for (const { label, change } of listTransfers(builder, identity, form))
      await update(label, change);
    if (status !== "finished") return await complete();

    const diagnosing = { ...context, resultAt: toIsoOr(form.diagnosedAt, resultAt) };
    const rationale = await sendRationale(diagnosing, care.radiologyIds);
    // Primer selalu urutan pertama (rank 1).
    const diagnoses = form.diagnoses.toSorted((a, b) => Number(b.primary) - Number(a.primary));
    const diagnosisIds: string[] = [];
    let rank = 0;
    for (const diagnosis of diagnoses) {
      const conditionId = await post(
        `Diagnosis ${diagnosis.code}`,
        "Condition",
        () => buildCondition(context, diagnosis, rationale.id),
        (payload) => client.condition.create(payload),
        { section: "diagnosis" }
      );
      diagnosisIds.push(conditionId);
      // Diagnosis kerja dan banding hanya dikirim sebagai Condition.
      if (diagnosis.certainty) continue;
      rank += 1;
      builder.addDiagnosisByCondition(conditionId, {
        display: diagnosis.name,
        use: createEncounterDiagnosisUse(DIAGNOSIS_USE[visitType]),
        rank,
      });
    }
    if (care.chiefComplaint) {
      builder.addDiagnosis(care.chiefComplaint(rank + 1));
    }
    const riskId = await sendRisk(diagnosing, {
      diagnosisId: diagnosisIds[0] ?? "",
      chiefComplaintId: care.chiefComplaintId,
    });
    await rationale.complete(diagnosisIds, riskId);
    await care.updateGoal();
    await sendDischarge(context, care, diagnosisIds);
    if (triage) await sendTriageDocument(context, triage, care);
    await sendResume(context);
    await update("Kunjungan selesai", () => finishEncounter(builder, form));
    return await complete();
  } catch (error) {
    if (error instanceof StepFailedError) return buildResult(true);
    throw error;
  }
}

/** Setiap resource di SDK punya `update` yang sama bentuknya; namanya nama resource. */
function updaterOf(client: VisitFlowClient) {
  type Updater = { update(input: { id: string; body: unknown }): Promise<{ id?: string }> };
  const clients = client as unknown as Record<string, Updater | undefined>;
  return async (resource: string, id: string, body: unknown) => {
    const updater = clients[resource.charAt(0).toLowerCase() + resource.slice(1)];
    if (!updater) throw new Error(`${resource} tidak bisa diperbarui.`);
    return updater.update({ id, body });
  };
}

function startEncounter(
  identity: VisitIdentity,
  form: VisitForm,
  status: "planned" | "arrived" | "in-progress",
  start: string
): EncounterBuilder {
  const { patient, practitioner, organizationId } = identity;
  const inpatient = form.visitType === "ranap";
  const elsewhere = status === "planned" && isWaitingElsewhere(form);
  const place = elsewhere ? identity.waitingLocation : identity.location;
  const builder = createEncounterBuilder({
    preset: PRESETS[form.visitType],
    identifier: createEncounterIdentifier(organizationId, identity.registrationNumber),
    status,
    period: { start },
    subject: { reference: `Patient/${patient.id}`, ...display(patient.name) },
    participant: [
      {
        ...createEncounterParticipant({
          practitionerId: practitioner.id,
          ...display(practitioner.name),
        }),
        period: { start },
      },
    ],
    location: createEncounterLocation({
      locationId: place.id,
      ...display(place.name),
      status: status === "planned" ? "planned" : "active",
      period: { start },
      serviceClass: serviceClass(
        form.visitType,
        form.serviceClass,
        elsewhere ? "kelas-tetap" : form.initialUpgradeClass
      ),
    }),
    serviceProvider: createEncounterServiceProviderReference(organizationId),
    ...(inpatient && form.admissionOrderId
      ? { basedOn: [{ reference: `ServiceRequest/${form.admissionOrderId}` }] }
      : {}),
    ...(inpatient && form.admitSource
      ? { hospitalization: createEncounterHospitalization({ admitSource: form.admitSource }) }
      : {}),
  });
  describeService(builder, form);
  return builder;
}

const isWaitingElsewhere = (form: VisitForm) =>
  Boolean(form.waitingLocationId || form.waitingLocationName);

/** Jenis layanan, status baru atau lama, dan layanan rumah sakit yang dituju. */
function describeService(builder: EncounterBuilder, form: VisitForm) {
  const { facilityNovelty, specialtyNovelty, episodeNovelty, healthcareServiceId } = form;
  const dead = form.visitType === "igd" && form.triageLevel === "death-on-arrival";
  if (dead) {
    const text = "Death service information";
    builder
      .setServiceType({ ...concept(HL7_SERVICE_TYPE_SYSTEM, DEATH_SERVICE, text), text })
      .addReasonCode(createEncounterReasonCode(DEAD_ON_ARRIVAL));
  } else if (form.serviceType) {
    const { serviceType } = form;
    builder.setServiceType(
      concept(HL7_SERVICE_TYPE_SYSTEM, serviceType, SERVICE_TYPES[serviceType])
    );
  }
  // Tanpa isi, SDK menulis `extension: []`, dan SATUSEHAT menolak array kosong (aturan 11100-11103).
  if (facilityNovelty || specialtyNovelty || episodeNovelty) {
    builder.setNovelty({
      ...(facilityNovelty ? { facility: facilityNovelty } : {}),
      ...(specialtyNovelty ? { specialty: specialtyNovelty } : {}),
      ...(episodeNovelty ? { episode: episodeNovelty } : {}),
    });
  }
  if (!healthcareServiceId) return;
  builder.merge({
    extension: [
      ...(builder.build().extension ?? []),
      {
        url: `${EXTENSION}/HealthcareService`,
        valueReference: { reference: `HealthcareService/${healthcareServiceId}` },
      },
    ],
  });
}

/** Kelas perawatan hanya berlaku di ranap; rajal dan IGD memakai kelas reguler. */
function serviceClass(
  visitType: VisitForm["visitType"],
  value: VisitForm["serviceClass"],
  upgradeClass?: VisitForm["moves"][number]["upgradeClass"]
): NonNullable<EncounterLocationInput["serviceClass"]> {
  if (visitType !== "ranap") return { careSetting: "outpatient", serviceClass: "reguler" };
  if (!value) throw new Error("Kelas perawatan belum diisi.");
  return {
    careSetting: "inpatient",
    serviceClass: value,
    ...(upgradeClass ? { upgradeClass } : {}),
  };
}

/**
 * Rawat inap dihitung sejak pasien masuk kamar, bukan sejak menunggu. Tempat menunggu yang berbeda
 * dari kamarnya (mis. IGD) tetap tercatat, lalu ditutup saat pasien pindah ke kamar.
 */
function enterWard(
  builder: EncounterBuilder,
  identity: VisitIdentity,
  form: VisitForm,
  at: string
) {
  builder.advanceStatus("in-progress", at);
  const { location, participant, classHistory } = builder.build();
  const period = { start: at };
  builder.merge({
    period,
    ...(isWaitingElsewhere(form)
      ? {}
      : { location: location.map((row) => ({ ...row, status: "active", period })) }),
    classHistory: classHistory.map((row) => ({ ...row, period })),
    ...(participant ? { participant: participant.map((row) => ({ ...row, period })) } : {}),
  });
  if (!isWaitingElsewhere(form)) return;
  builder.moveToLocation(
    {
      locationId: identity.location.id,
      ...display(identity.location.name),
      status: "active",
      period,
      serviceClass: serviceClass(form.visitType, form.serviceClass, form.initialUpgradeClass),
    },
    at
  );
}

/** Pergantian DPJP menutup dokter sebelumnya; rawat bersama menambah dokter tanpa menutupnya. */
function changeDoctor(
  builder: EncounterBuilder,
  type: VisitForm["doctors"][number]["type"],
  doctor: { id: string; name: string },
  at: string
) {
  const participant = (builder.build().participant ?? []).map((row) =>
    type === "ATND" && row.type?.[0]?.coding?.[0]?.code === "ATND" && !row.period?.end
      ? { ...row, period: { ...row.period, end: at } }
      : row
  );
  const next = createEncounterParticipant({
    practitionerId: doctor.id,
    ...display(doctor.name),
    typeCode: type,
    typeDisplay: type === "ATND" ? "attender" : "secondary performer",
  });
  builder.merge({ participant: [...participant, { ...next, period: { start: at } }] });
}

/** Mulai observasi (IGD), pindah ruang, dan dokter lain, diurutkan menurut jamnya. */
function listTransfers(builder: EncounterBuilder, identity: VisitIdentity, form: VisitForm) {
  if (form.visitType === "rajal") return [];
  const list = form.moves.map((move, index) => ({
    at: move.at,
    label: "Pindah ruang",
    change: () => {
      const target = identity.moves[index];
      if (!target) throw new Error("Ruang tujuan belum ada.");
      const at = toIso(move.at);
      builder.moveToLocation(
        {
          locationId: target.id,
          ...display(target.name),
          status: "active",
          period: { start: at },
          serviceClass: serviceClass(
            form.visitType,
            move.serviceClass || form.serviceClass,
            move.upgradeClass
          ),
        },
        at
      );
    },
  }));
  for (const [index, { at, type }] of form.doctors.entries()) {
    const label = type === "ATND" ? "Pergantian DPJP" : "Rawat bersama";
    const change = () => {
      const doctor = identity.doctors[index];
      if (!doctor) throw new Error("Dokter belum ada.");
      changeDoctor(builder, type, doctor, toIso(at));
    };
    list.push({ at, label, change });
  }
  if (form.visitType === "igd" && form.observationAt) {
    const { observationAt } = form;
    const change = () => {
      const start = toIso(observationAt);
      const observation = createEncounterClass("OBSENC");
      const history = builder.build().classHistory ?? [];
      builder.setClass(observation).merge({
        classHistory: [
          ...history.map((row) =>
            row.period.end ? row : { ...row, period: { ...row.period, end: start } }
          ),
          { class: observation, period: { start } },
        ],
      });
    };
    list.push({ at: observationAt, label: "Mulai observasi", change });
  }
  return list.toSorted((a, b) => a.at.localeCompare(b.at));
}

function finishEncounter(builder: EncounterBuilder, form: VisitForm) {
  const end = toIso(form.finishedAt);
  const { dischargeDisposition: code, dischargeNote, visitType } = form;
  const admitSource = visitType === "ranap" ? form.admitSource : "";
  builder
    .setInpatientHospitalization({
      dischargeDisposition: createEncounterDischargeDisposition(code, dischargeNote || undefined),
      ...(admitSource ? { admitSource } : {}),
    })
    .finish(end)
    .setLength(visitLength(builder.build().period.start, end, visitType));
}

/** Rawat inap dihitung dalam hari (minimal satu), kunjungan lain dalam menit. */
function visitLength(start: string, end: string, visitType: VisitForm["visitType"]) {
  const minutes = (Date.parse(end) - Date.parse(start)) / 60_000;
  const [value, unit] =
    visitType === "ranap"
      ? ([Math.max(1, Math.round(minutes / 1_440)), "d"] as const)
      : ([minutes, "min"] as const);
  return { value, unit, system: UCUM_SYSTEM, code: unit };
}

const CERTAINTY = { provisional: "Provisional", differential: "Differential" } as const;

function buildCondition(
  context: ClinicalContext,
  { code, name, certainty, onsetAt, note }: VisitForm["diagnoses"][number],
  rationaleId: string
): ConditionCreateInput {
  const { subject, encounter, practitioner } = references(context);
  const assessment = linksTo("ClinicalImpression", [rationaleId]);
  return {
    resourceType: "Condition",
    clinicalStatus: concept(`${HL7}/condition-clinical`, "active", "Active"),
    ...(certainty
      ? {
          verificationStatus: concept(
            `${HL7}/condition-ver-status`,
            certainty,
            CERTAINTY[certainty]
          ),
        }
      : {}),
    category: [concept(`${HL7}/condition-category`, "encounter-diagnosis", "Encounter Diagnosis")],
    code: concept(ICD10, code, name),
    subject,
    encounter,
    ...(onsetAt ? { onsetDateTime: toIso(onsetAt) } : {}),
    recordedDate: toIsoOr(context.form.diagnosedAt, context.examinedAt),
    recorder: practitioner,
    ...(assessment.length ? { stage: [{ assessment }] } : {}),
    ...(note ? { note: [{ text: note }] } : {}),
  };
}

function display(name: string): { display?: string } {
  return name ? { display: name } : {};
}
