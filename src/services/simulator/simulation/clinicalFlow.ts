import { sendAnamnesis, sendExam } from "./anamnesisFlow";
import {
  sendDailyConditions,
  sendFunctional,
  sendGoal,
  sendIllnessCourse,
  sendScreeningTools,
} from "./assessmentFlow";
import { sendDeviceRequests } from "./deviceFlow";
import { sendDiet } from "./dietFlow";
import { sendCarePlans } from "./dischargeFlow";
import { toIsoOr, type CareResult, type ClinicalContext } from "./flowContext";
import { sendLaboratory } from "./laboratoryFlow";
import { sendAdministrations, sendPrescriptions } from "./pharmacyFlow";
import { sendProcedures } from "./procedureFlow";
import { sendRadiology } from "./radiologyFlow";
import { sendScreening } from "./screeningFlow";
import { sendSurgery } from "./surgeryFlow";

/**
 * Selama dilayani, urutannya mengikuti panduan Resume Medis: anamnesis, pemeriksaan fisik, skrining,
 * pemeriksaan fungsional, perjalanan penyakit, tujuan dan rencana rawat, laboratorium, radiologi,
 * tindakan, operasi, obat, alkes, dan diet.
 */
export async function sendCare(context: ClinicalContext): Promise<CareResult> {
  const { form, examinedAt } = context;
  const anamnesis = { ...context, examinedAt: toIsoOr(form.anamnesisAt, examinedAt) };
  const examination = { ...context, examinedAt: toIsoOr(form.physicalExamAt, examinedAt) };
  const complaint = await sendAnamnesis(anamnesis);
  const exam = await sendExam(examination);
  const screeningIds = await sendScreening(examination);
  await sendScreeningTools(examination);
  await sendFunctional(examination);
  await sendIllnessCourse(anamnesis);
  const updateGoal = await sendGoal(context, complaint.chiefComplaintId);
  await sendCarePlans(context);
  await sendDailyConditions(context);
  await sendLaboratory(context);
  const radiologyIds = await sendRadiology(context);
  const procedureIds = [...(await sendProcedures(context)), ...(await sendSurgery(context))];
  const prescriptionIds = await sendPrescriptions(context);
  const administrationIds = await sendAdministrations(context, prescriptionIds);
  const devices = await sendDeviceRequests(context);
  await sendDiet(context);
  return {
    ...complaint,
    exam,
    updateGoal,
    radiologyIds,
    screeningIds,
    procedureIds,
    prescriptionIds,
    administrationIds,
    devices,
  };
}
