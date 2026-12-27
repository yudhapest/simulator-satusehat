import { KFA_SYSTEM, SNOMED_CT_SYSTEM, UCUM_SYSTEM } from "@digitalmedika/satusehat";
import {
  COMPOUND_FORMS,
  COMPOUND_TYPES,
  type DOSE_UNITS,
} from "../../../requests/simulator/clinicalTerms";
import type { VisitForm } from "../../../requests/simulator/visitRequest";
import { concept, HL7, officialNumber, TERMINOLOGY } from "./flowContext";

export type DoseUnit = (typeof DOSE_UNITS)[number];
type Compound = VisitForm["compounds"][number];
type Ingredient = VisitForm["compoundIngredients"][number];

const DRUG_FORMS = `${HL7}/v3-orderableDrugForm`;
const UNITS: Record<DoseUnit, { system: string; unit: string }> = {
  TAB: { system: DRUG_FORMS, unit: "TAB" },
  CAP: { system: DRUG_FORMS, unit: "CAP" },
  SUPP: { system: DRUG_FORMS, unit: "SUPP" },
  POWD: { system: DRUG_FORMS, unit: "POWD" },
  mL: { system: UCUM_SYSTEM, unit: "mL" },
  g: { system: UCUM_SYSTEM, unit: "g" },
  mg: { system: UCUM_SYSTEM, unit: "mg" },
  "413516001": { system: SNOMED_CT_SYSTEM, unit: "Ampule" },
  "415818006": { system: SNOMED_CT_SYSTEM, unit: "Vial" },
  "418530008": { system: SNOMED_CT_SYSTEM, unit: "Tube" },
  "419672006": { system: SNOMED_CT_SYSTEM, unit: "Bottle" },
};

export function amount(value: string, unit: DoseUnit | "") {
  if (!unit) throw new Error("Satuan obat belum dipilih.");
  return { value: Number(value), ...UNITS[unit], code: unit };
}

const typeExtension = (code: string, display: string) => ({
  url: "https://fhir.kemkes.go.id/r4/StructureDefinition/MedicationType",
  valueCodeableConcept: concept(`${TERMINOLOGY}/CodeSystem/medication-type`, code, display),
});

/** Obat disisipkan (contained) sesuai panduan, tanpa membuat Medication terpisah. */
function contain(organizationId: string, itemNumber: string, name: string, content: object) {
  return {
    contained: [
      {
        resourceType: "Medication",
        id: "obat",
        identifier: [officialNumber(`medication/${organizationId}`, itemNumber)],
        status: "active",
        ...content,
      },
    ],
    medicationReference: { reference: "#obat", display: name },
  };
}

/** Obat jadi. */
export const plainMedication = (
  organizationId: string,
  itemNumber: string,
  row: Pick<VisitForm["prescriptions"][number], "code" | "name" | "lotNumber" | "expirationDate">,
  /** Nomor batch baru diketahui saat obat diserahkan atau diberikan. */
  { batch }: { batch: boolean }
) =>
  contain(organizationId, itemNumber, row.name, {
    ...(batch && (row.lotNumber || row.expirationDate)
      ? {
          batch: {
            ...(row.lotNumber ? { lotNumber: row.lotNumber } : {}),
            ...(row.expirationDate ? { expirationDate: row.expirationDate } : {}),
          },
        }
      : {}),
    extension: [typeExtension("NC", "Non-compound")],
    code: concept(KFA_SYSTEM, row.code, row.name),
  });

export const ingredientsOf = (form: VisitForm, compound: Compound) =>
  form.compoundIngredients.filter((row) => row.compoundName === compound.name);

/** Produk yang dipakai membuat racikan. Bahan non d.t.d. sudah berupa produk, jadi boleh kosong. */
export function usedProduct(type: Compound["type"], row: Ingredient) {
  const product = {
    code: row.productCode,
    name: row.productName,
    amount: row.productAmount,
    unit: row.productUnit,
  };
  return row.productCode || type === "SD" ? product : row;
}

/**
 * Obat racikan. Takaran bahannya mengikuti panduan: d.t.d. pada resep ditulis per satu sediaan jadi;
 * selain itu jumlah bahan dibagi jumlah sediaan yang dibuat.
 */
export function compoundMedication(
  organizationId: string,
  itemNumber: string,
  form: VisitForm,
  compound: Compound,
  stage: "request" | "dispense"
) {
  const { type, name, quantity } = compound;
  const { display, unit } = COMPOUND_FORMS[compound.form];
  const perUnit = type === "SD" && stage === "request";
  return contain(organizationId, itemNumber, name, {
    extension: [typeExtension(type, COMPOUND_TYPES[type].display)],
    form: concept(`${TERMINOLOGY}/CodeSystem/medication-form`, compound.form, display),
    ingredient: ingredientsOf(form, compound).map((row) => {
      const item = stage === "request" ? row : usedProduct(type, row);
      return {
        itemCodeableConcept: concept(KFA_SYSTEM, item.code, item.name),
        isActive: true,
        strength: {
          numerator: amount(item.amount, item.unit),
          denominator: amount(perUnit ? "1" : quantity, unit),
        },
      };
    }),
  });
}
