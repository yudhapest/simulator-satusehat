import { UCUM_SYSTEM } from "@digitalmedika/satusehat";
import { toIsoOr, references, snomed, type ClinicalContext } from "./flowContext";

/** Satu NutritionOrder per kunjungan: jenis diet, zat gizi, pantangan, dan anjurannya. */
export async function sendDiet(context: ClinicalContext) {
  const { client, form, post, examinedAt } = context;
  const { dietItems, dietInstruction, dietIntent } = form;
  if (dietItems.length === 0 && !dietInstruction) return;
  const { subject, encounter, practitioner } = references(context);
  const pick = (type: (typeof dietItems)[number]["type"]) =>
    dietItems.filter((row) => row.type === type);
  const types = pick("type").map((row) => snomed(row.code, row.name));
  const excluded = pick("exclude").map((row) => snomed(row.code, row.name));
  const nutrient = pick("nutrient").map((row) => ({
    modifier: snomed(row.code, row.name),
    amount: { value: Number(row.amount), unit: row.unit, system: UCUM_SYSTEM, code: row.unit },
  }));

  await post(
    dietIntent === "order" ? "Permintaan diet" : "Rekomendasi diet",
    "NutritionOrder",
    () => ({
      resourceType: "NutritionOrder" as const,
      status: "active" as const,
      intent: dietIntent,
      patient: subject,
      encounter,
      dateTime: toIsoOr(form.dietOrderedAt, examinedAt),
      orderer: practitioner,
      ...(excluded.length ? { excludeFoodModifier: excluded } : {}),
      ...(types.length || nutrient.length || dietInstruction
        ? {
            oralDiet: {
              ...(types.length ? { type: types } : {}),
              ...(nutrient.length ? { nutrient } : {}),
              ...(dietInstruction ? { instruction: dietInstruction } : {}),
            },
          }
        : {}),
    }),
    (payload) => client.nutritionOrder.create(payload),
    { section: "diet" }
  );
}
