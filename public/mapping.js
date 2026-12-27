/*
 * Isian form -> resource dan field FHIR. Satu-satunya sumber untuk keterangan di bawah isian, tombol
 * Mapping di tabel, dan tab Mapping Field. tests/unit/public/mapping.test.ts mengubah setiap isian lalu
 * memastikan field yang disebut di sini memang ikut berubah di request-nya.
 */
window.App.mapping = (function () {
  /** `note`: kode yang diisi otomatis atau keterangan; `paths` dari yang paling utama. */
  const to = (note, ...paths) => ({ note, paths });
  const vital = (loinc, unit) =>
    to(`LOINC ${loinc}, satuan ${unit}`, "Observation.valueQuantity.value");
  const nips = (loinc) =>
    to(
      `Bagian dari NIPS, komponen LOINC ${loinc}`,
      "Observation.component.valueCodeableConcept.coding.code",
      "Observation.component.valueQuantity.value"
    );
  const abcde = (loinc) => to(`Komponen LOINC ${loinc}`, "Observation.component.valueString");
  const report = (loinc) =>
    to(`Laporan Operasi, bagian LOINC ${loinc}`, "Composition.section.text.div");
  /** Kode dan nama resminya: satu pasang di `coding`. */
  const codeName = (note, ...concepts) => ({
    code: to(note, ...concepts.map((path) => `${path}.coding.code`)),
    name: to("Nama resmi kodenya", ...concepts.map((path) => `${path}.coding.display`)),
  });
  const DOSAGE = ["MedicationRequest.dosageInstruction", "MedicationDispense.dosageInstruction"];
  const dosage = (note, path) => to(note, ...DOSAGE.map((start) => `${start}.${path}`));
  const dosing = {
    dose: dosage("Sekali minum", "doseAndRate.doseQuantity.value"),
    frequency: dosage("Kali per hari", "timing.repeat.frequency"),
    days: to(
      "Lama hari",
      "MedicationRequest.dispenseRequest.expectedSupplyDuration.value",
      "MedicationDispense.daysSupply.value"
    ),
    quantity: to(
      "Jumlah seluruhnya",
      "MedicationRequest.dispenseRequest.quantity.value",
      "MedicationDispense.quantity.value"
    ),
    route: dosage("Kode ATC", "route.coding.code"),
    instruction: dosage("", "patientInstruction"),
    advice: dosage("SNOMED CT", "additionalInstruction.coding.code"),
    orderedAt: to("", "MedicationRequest.authoredOn"),
    preparedAt: to("", "MedicationDispense.whenPrepared"),
    handedOverAt: to("", "MedicationDispense.whenHandedOver"),
    dispensed: to("Ya: MedicationDispense dibuat", "MedicationDispense.status"),
    takeHome: to(
      "Ya: masuk Obat Pulang di Resume Medis",
      "Composition.section.section.entry.reference"
    ),
  };

  const fields = {
    // Pendaftaran
    visitType: to("AMB rawat jalan, EMER IGD, IMP rawat inap", "Encounter.class.code"),
    patientName: to("Juga di semua resource lain", "Encounter.subject.display"),
    patientIhsNumber: to("Patient/{No. IHS}, di semua resource", "Encounter.subject.reference"),
    doctorName: to(
      "Juga performer, requester, dan author",
      "Encounter.participant.individual.display"
    ),
    practitionerId: to(
      "Practitioner/{No. IHS}",
      "Encounter.participant.individual.reference",
      "Observation.performer.reference",
      "ServiceRequest.requester.reference",
      "Condition.recorder.reference"
    ),
    locationName: to("", "Encounter.location.location.display"),
    locationId: to(
      "Location/{ID}",
      "Encounter.location.location.reference",
      "MedicationDispense.location.reference"
    ),
    registrationNumber: to(
      "sys-ids.kemkes.go.id/encounter/{Organization ID}",
      "Encounter.identifier.value"
    ),
    status: to(
      "arrived, in-progress, finished",
      "Encounter.status",
      "Encounter.statusHistory.status"
    ),
    arrivedAt: to(
      "Ranap: awal status planned",
      "Encounter.period.start",
      "Encounter.statusHistory.period.start"
    ),
    triagedAt: to(
      "Status triaged",
      "Encounter.statusHistory.period.start",
      "Observation.effectiveDateTime",
      "Procedure.performedPeriod.start"
    ),
    inProgressAt: to(
      "Status in-progress. Ranap: juga Encounter.period.start",
      "Encounter.statusHistory.period.start"
    ),
    observationAt: to("Kelas OBSENC", "Encounter.classHistory.period.start"),
    finishedAt: to(
      "Status finished",
      "Encounter.period.end",
      "Encounter.statusHistory.period.end",
      "Composition.date"
    ),
    serviceType: to("Kode HL7 service-type", "Encounter.serviceType.coding.code"),
    healthcareServiceId: to(
      "Extension HealthcareService",
      "Encounter.extension.valueReference.reference"
    ),
    facilityNovelty: to("Extension EncounterToFacility", "Encounter.extension.valueCode"),
    specialtyNovelty: to("Extension EncounterToSpecialty", "Encounter.extension.valueCode"),
    episodeNovelty: to("Extension EncounterToEpisode", "Encounter.extension.valueCode"),
    serviceClass: to(
      "Extension ServiceClass, bagian value",
      "Encounter.location.extension.extension.valueCodeableConcept.coding.code"
    ),
    initialUpgradeClass: to(
      "Extension ServiceClass, bagian upgradeClassIndicator",
      "Encounter.location.extension.extension.valueCodeableConcept.coding.code"
    ),
    admitSource: to("", "Encounter.hospitalization.admitSource.coding.code"),
    admissionOrderId: to("ServiceRequest/{ID}", "Encounter.basedOn.reference"),
    waitingLocationName: to("Lokasi pertama, sebelum kamar", "Encounter.location.location.display"),
    waitingLocationId: to("Location/{ID}", "Encounter.location.location.reference"),
    moves: {
      at: to(
        "Lokasi lama ditutup, lokasi baru dimulai",
        "Encounter.location.period.start",
        "Encounter.location.period.end"
      ),
      locationName: to("", "Encounter.location.location.display"),
      locationId: to("Location/{ID}", "Encounter.location.location.reference"),
      serviceClass: to(
        "Extension ServiceClass, bagian value",
        "Encounter.location.extension.extension.valueCodeableConcept.coding.code"
      ),
      upgradeClass: to(
        "Extension ServiceClass, bagian upgradeClassIndicator",
        "Encounter.location.extension.extension.valueCodeableConcept.coding.code"
      ),
    },
    doctors: {
      at: to("", "Encounter.participant.period.start"),
      type: to("ATND: DPJP, SPRF: rawat bersama", "Encounter.participant.type.coding.code"),
      doctorName: to("", "Encounter.participant.individual.display"),
      practitionerId: to("Practitioner/{No. IHS}", "Encounter.participant.individual.reference"),
    },
    // Triase
    arrivalTransport: to("LOINC 74286-6", "Observation.valueCodeableConcept.coding.code"),
    arrivalTransportNote: to("LOINC 74286-6", "Observation.valueCodeableConcept.text"),
    referralLetter: to("Kode Kemenkes OC000034", "Observation.valueBoolean"),
    triageLevel: to("LOINC 75910-0", "Observation.valueCodeableConcept.coding.code"),
    airway: abcde("69046-1"),
    breathing: abcde("103776-1"),
    circulation: abcde("28256-6"),
    disability: abcde("101720-1"),
    exposure: abcde("104964-2"),
    triageCategory: to("SNOMED CT 273887006", "Observation.valueCodeableConcept.coding.code"),
    screeningAnswers: {
      question: to(
        "Umum: satu Observation per pertanyaan. Batuk dan gizi: item kuesioner",
        "Observation.code.coding.code",
        "QuestionnaireResponse.item.linkId"
      ),
      answer: to("", "Observation.valueBoolean", "QuestionnaireResponse.item.answer.valueBoolean"),
    },
    nortonScore: to("LOINC 75249-3", "Observation.valueQuantity.value"),
    weightLoss: to(
      "Kuesioner Q0024",
      "QuestionnaireResponse.item.answer.item.answer.valueQuantity.value"
    ),
    nutritionScore: to("Kode Kemenkes OC000184", "Observation.valueQuantity.value"),
    nutritionRisk: to("Kode Kemenkes OC000184", "Observation.interpretation.coding.code"),
    // Anamnesis
    anamnesisAt: to(
      "",
      "Condition.recordedDate",
      "AllergyIntolerance.recordedDate",
      "MedicationStatement.dateAsserted",
      "FamilyMemberHistory.date"
    ),
    complaints: {
      type: to("chief-complaint untuk keluhan utama", "Condition.category.coding.code"),
      ...codeName("SNOMED CT", "Condition.code"),
      onsetAt: to("", "Condition.onsetDateTime"),
      note: to("", "Condition.note.text"),
    },
    histories: {
      type: to(
        "Keluarga dikirim sebagai FamilyMemberHistory",
        "Condition.clinicalStatus.coding.code"
      ),
      ...codeName("SNOMED CT", "Condition.code", "FamilyMemberHistory.condition.code"),
      onsetAt: to("Hanya riwayat pribadi", "Condition.onsetDateTime"),
      note: to("", "Condition.note.text", "FamilyMemberHistory.condition.onsetString"),
    },
    allergies: {
      category: to("", "AllergyIntolerance.category"),
      ...codeName("KFA atau SNOMED CT", "AllergyIntolerance.code"),
      reaction: to("", "AllergyIntolerance.reaction.manifestation.text"),
    },
    medicationHistories: {
      ...codeName("KFA", "MedicationStatement.medicationCodeableConcept"),
      status: to("", "MedicationStatement.status"),
      category: to("", "MedicationStatement.category.coding.code"),
      dosage: to("", "MedicationStatement.dosage.text"),
      takenAt: to("", "MedicationStatement.effectiveDateTime"),
      note: to("", "MedicationStatement.note.text"),
    },
    illnessCourse: to("SNOMED CT 312850006", "ClinicalImpression.summary"),
    // Pemeriksaan
    physicalExamAt: to(
      "Semua hasil di tab ini",
      "Observation.effectiveDateTime",
      "Observation.issued"
    ),
    systolic: vital("8480-6", "mm[Hg]"),
    diastolic: vital("8462-4", "mm[Hg]"),
    heartRate: vital("8867-4", "/min"),
    respiratoryRate: vital("9279-1", "/min"),
    temperature: vital("8310-5", "Cel"),
    height: vital("8302-2", "cm"),
    weight: vital("29463-7", "kg"),
    bodySurfaceArea: vital("8277-6", "m2"),
    consciousness: to("LOINC 67775-7", "Observation.valueCodeableConcept.coding.code"),
    examFindings: {
      site: to("Kode LOINC per bagian tubuh", "Observation.code.coding.code"),
      finding: to("", "Observation.valueString"),
    },
    pain: to("SNOMED CT 22253000", "Observation.valueBoolean"),
    painScale: to("Menentukan kode skalanya", "Observation.code.coding.code"),
    painScore: to("Kode sesuai Skala", "Observation.valueInteger"),
    painLocation: to("SNOMED CT 22253000", "Observation.bodySite.text"),
    painCause: to("Komponen OC000023", "Observation.component.valueString"),
    painDuration: to("Komponen LOINC 38207-7", "Observation.component.valueQuantity.value"),
    painDurationUnit: to("Satuan UCUM", "Observation.component.valueQuantity.code"),
    painFrequency: to("Komponen SNOMED CT 700469003", "Observation.component.valueString"),
    nipsFace: nips("95624-3"),
    nipsCry: nips("95622-7"),
    nipsBreathing: nips("98009-4"),
    nipsArms: nips("98010-2"),
    nipsLegs: nips("98011-0"),
    nipsArousal: nips("95623-5"),
    fallScale: to("Menentukan kode skalanya", "Observation.code.coding.code"),
    fallScore: to(
      "Kategori risikonya di interpretation",
      "Observation.valueQuantity.value",
      "Observation.interpretation.coding.code"
    ),
    psychological: to("LOINC 8693-4", "Observation.valueCodeableConcept.coding.code"),
    psychologicalNote: to("LOINC 8693-4", "Observation.valueCodeableConcept.text"),
    adlScore: to("SNOMED CT 715823002", "Observation.valueQuantity.value"),
    carePlan: to("Kategori TK000068", "CarePlan.description"),
    medicalInstruction: to("Kategori TK000068", "CarePlan.description"),
    goal: to("", "Goal.description.text"),
    goalAchievement: to("Dikirim saat kunjungan selesai", "Goal.achievementStatus.coding.code"),
    goalTargets: {
      ...codeName("LOINC", "Goal.target.measure"),
      dueDate: to("", "Goal.target.dueDate"),
    },
    dailyConditions: {
      ...codeName("SNOMED CT", "Condition.code"),
      onsetAt: to("", "Condition.onsetDateTime"),
      note: to("", "Condition.note.text"),
      resolvedAt: to("", "Condition.abatementDateTime"),
      resolvedNote: to("Dikirim saat kondisinya hilang", "Condition.note.text"),
    },
    // Laboratorium
    fastingStartedAt: to("SNOMED CT 792805006", "Procedure.performedPeriod.start"),
    labOrders: {
      ...codeName("LOINC", "ServiceRequest.code", "DiagnosticReport.code"),
      specimen: to("SNOMED CT", "Specimen.type.coding.code"),
      fasting: to("", "Specimen.collection.fastingStatusCodeableConcept.coding.code"),
      priority: to("", "ServiceRequest.priority"),
      section: to("Kode HL7 v2-0074", "DiagnosticReport.category.coding.code"),
      method: to("SNOMED CT", "Specimen.collection.method.coding.code"),
      site: to("SNOMED CT", "Specimen.collection.bodySite.coding.code"),
      volume: to("Satuan mL", "Specimen.collection.quantity.value"),
      orderedAt: to("", "ServiceRequest.authoredOn"),
      collectedAt: to(
        "",
        "Specimen.collection.collectedDateTime",
        "ServiceRequest.occurrenceDateTime"
      ),
      fixedAt: to("Prosedur SNOMED CT 787378005", "Specimen.processing.timeDateTime"),
      transportedAt: to("Extension TransportedTime", "Specimen.extension.valueDateTime"),
      receivedAt: to("", "Specimen.receivedTime"),
      processedAt: to("Prosedur SNOMED CT 9265001", "Specimen.processing.timeDateTime"),
      resultedAt: to(
        "Jam hasil keluar dari lab",
        "Observation.effectiveDateTime",
        "DiagnosticReport.effectiveDateTime"
      ),
      resultReceivedAt: to(
        "Jam hasil diterima unit pengirim",
        "Observation.issued",
        "DiagnosticReport.issued"
      ),
      condition: to("", "Specimen.condition.text"),
      note: to("", "ServiceRequest.note.text"),
      conclusion: to("", "DiagnosticReport.conclusion"),
    },
    labResults: {
      orderCode: to(
        "Permintaan yang dijawab",
        "Observation.basedOn.reference",
        "DiagnosticReport.result.reference"
      ),
      ...codeName("LOINC", "Observation.code"),
      value: to("Angka. Teks menjadi valueString", "Observation.valueQuantity.value"),
      valueCode: to("LOINC LA atau SNOMED CT", "Observation.valueCodeableConcept.coding.code"),
      unit: to("UCUM", "Observation.valueQuantity.code"),
      interpretation: to("", "Observation.interpretation.coding.code"),
      low: to("", "Observation.referenceRange.low.value"),
      high: to("", "Observation.referenceRange.high.value"),
      referenceText: to("", "Observation.referenceRange.text"),
    },
    // Radiologi
    pregnancy: to("LOINC 82810-3", "Observation.valueCodeableConcept.coding.code"),
    radiologyFasting: to("SNOMED CT 792805006", "Procedure.status"),
    radiologyFastingStartedAt: to("SNOMED CT 792805006", "Procedure.performedPeriod.start"),
    contrastAllergy: to("", "AllergyIntolerance.clinicalStatus.coding.code"),
    contrastAllergyName: to("", "AllergyIntolerance.code.coding.display"),
    contrastAllergyCode: to("KFA", "AllergyIntolerance.code.coding.code"),
    radiologies: {
      ...codeName("LOINC", "ServiceRequest.code", "Observation.code", "DiagnosticReport.code"),
      modality: to("Kode DICOM", "ServiceRequest.orderDetail.coding.code"),
      aeTitle: to("System ae-title", "ServiceRequest.orderDetail.coding.display"),
      priority: to("", "ServiceRequest.priority"),
      orderedAt: to("", "ServiceRequest.authoredOn"),
      scheduledAt: to(
        "Jam pemeriksaan dikerjakan",
        "ServiceRequest.occurrenceDateTime",
        "Observation.effectiveDateTime",
        "DiagnosticReport.effectiveDateTime"
      ),
      resultedAt: to("", "Observation.issued", "DiagnosticReport.issued"),
      contrastCode: to("KFA", "ServiceRequest.orderDetail.coding.code"),
      contrastName: to("", "ServiceRequest.orderDetail.coding.display"),
      note: to("", "ServiceRequest.note.text"),
      imagingStudyId: to(
        "ImagingStudy/{ID}",
        "DiagnosticReport.imagingStudy.reference",
        "Observation.derivedFrom.reference"
      ),
      result: to("", "Observation.valueString"),
      conclusion: to("", "DiagnosticReport.conclusion"),
    },
    // Diagnosis
    diagnosedAt: to("", "Condition.recordedDate", "ClinicalImpression.date"),
    diagnoses: {
      ...codeName("ICD-10", "Condition.code"),
      primary: to(
        "Primer: urutan pertama, diagnosis.rank 1",
        "Encounter.diagnosis.condition.display"
      ),
      certainty: to("", "Condition.verificationStatus.coding.code"),
      onsetAt: to("", "Condition.onsetDateTime"),
      note: to("", "Condition.note.text"),
    },
    clinicalRationale: to("Kode Kemenkes TK000056", "ClinicalImpression.summary"),
    riskType: to("SNOMED CT", "RiskAssessment.code.coding.code"),
    riskProbability: to("Persen dibagi 100", "RiskAssessment.prediction.probabilityDecimal"),
    riskOutcomeName: to("", "RiskAssessment.prediction.outcome.coding.display"),
    riskOutcomeCode: to("SNOMED CT", "RiskAssessment.prediction.outcome.coding.code"),
    riskMitigation: to("", "RiskAssessment.mitigation"),
    // Tindakan
    procedures: {
      category: to("SNOMED CT", "Procedure.category.coding.code"),
      ...codeName("ICD-9-CM", "Procedure.code", "ServiceRequest.code"),
      priority: to("", "ServiceRequest.priority"),
      orderedAt: to("", "ServiceRequest.authoredOn"),
      startedAt: to("", "Procedure.performedPeriod.start", "ServiceRequest.occurrenceDateTime"),
      endedAt: to("", "Procedure.performedPeriod.end", "Observation.effectiveDateTime"),
      note: to("", "Procedure.note.text", "ServiceRequest.note.text"),
      exam: to("Menentukan kode EKG atau ekokardiografi", "Observation.code.coding.code"),
      result: to("", "Observation.valueString"),
    },
    procedureResults: {
      procedureCode: to("Tindakan yang dinilai", "Observation.component.code.coding.code"),
      component: to("", "Observation.component.code.coding.code"),
      value: to("Ya atau Tidak. Angka menjadi valueQuantity", "Observation.component.valueBoolean"),
    },
    procedureReportCode: to(
      "Laporan Tindakan, LOINC 28570-0",
      "Composition.event.code.coding.code"
    ),
    procedureReport: {
      section: to("LOINC per bagian", "Composition.section.code.coding.code"),
      text: to("", "Composition.section.text.div"),
    },
    // Operasi
    surgeryStartedAt: to("", "Procedure.performedPeriod.start", "Composition.event.period.start"),
    surgeryEndedAt: to(
      "",
      "Procedure.performedPeriod.end",
      "Composition.event.period.end",
      "Composition.date"
    ),
    surgeryCode: to("ICD-9-CM", "Procedure.code.coding.code", "Composition.event.code.coding.code"),
    surgeryName: to(
      "Laporan Operasi, bagian LOINC 10223-6",
      "Procedure.code.coding.display",
      "Composition.section.text.div"
    ),
    surgeryAnesthesia: report("59774-0"),
    surgeryBloodLoss: report("59770-8"),
    surgeryPreDiagnosis: report("10219-4"),
    surgeryPostDiagnosis: report("10218-6"),
    surgeryPlanned: report("59772-4"),
    surgeryIndication: report("59768-2"),
    surgeryDescription: report("29554-3"),
    surgeryFindings: report("59776-5"),
    surgeryComplications: report("55109-3"),
    surgerySpecimens: report("59773-2"),
    surgeryFluids: report("10216-0"),
    surgeryDrains: report("11537-8"),
    surgeryImplants: report("59771-6"),
    surgeryDisposition: report("59775-7"),
    surgeryPlan: report("18776-5"),
    surgeryConditions: {
      type: to("Bagian komplikasi atau temuan", "Composition.section.entry.reference"),
      ...codeName("ICD-10", "Condition.code"),
    },
    // Farmasi
    prescriptions: {
      ...codeName(
        "KFA 92 atau 93; penyerahan 93",
        "MedicationRequest.contained.code",
        "MedicationDispense.contained.code"
      ),
      ...dosing,
      unit: dosage("Orderable drug form, UCUM, atau SNOMED CT", "doseAndRate.doseQuantity.code"),
      course: to("", "MedicationRequest.courseOfTherapyType.coding.code"),
      when: dosage("", "timing.repeat.when"),
      asNeeded: dosage("", "asNeededCodeableConcept.text"),
      firstDays: to(
        "Penyerahan dipecah dua",
        "MedicationDispense.daysSupply.value",
        "MedicationDispense.quantity.value"
      ),
      lotNumber: to("", "MedicationDispense.contained.batch.lotNumber"),
      expirationDate: to("", "MedicationDispense.contained.batch.expirationDate"),
    },
    compounds: {
      name: to("", "MedicationRequest.medicationReference.display"),
      type: to(
        "Extension MedicationType",
        "MedicationRequest.contained.extension.valueCodeableConcept.coding.code"
      ),
      form: to("KFA bentuk sediaan", "MedicationRequest.contained.form.coding.code"),
      ...dosing,
    },
    compoundIngredients: {
      compoundName: to(
        "Racikan pemilik bahan ini",
        "MedicationRequest.contained.ingredient.itemCodeableConcept.coding.code"
      ),
      ...codeName(
        "KFA 91 (d.t.d.), 92, atau 93",
        "MedicationRequest.contained.ingredient.itemCodeableConcept"
      ),
      amount: to("", "MedicationRequest.contained.ingredient.strength.numerator.value"),
      unit: to("", "MedicationRequest.contained.ingredient.strength.numerator.code"),
      productCode: to(
        "KFA 93",
        "MedicationDispense.contained.ingredient.itemCodeableConcept.coding.code"
      ),
      productName: to(
        "",
        "MedicationDispense.contained.ingredient.itemCodeableConcept.coding.display"
      ),
      productAmount: to("", "MedicationDispense.contained.ingredient.strength.numerator.value"),
      productUnit: to("", "MedicationDispense.contained.ingredient.strength.numerator.code"),
    },
    prescriptionReviewedAt: to("Kuesioner Q0007", "QuestionnaireResponse.authored"),
    prescriptionReview: {
      question: to("Kuesioner Q0007", "QuestionnaireResponse.item.item.linkId"),
      answer: to(
        "Pertanyaan 3.2 sampai 3.5: valueBoolean",
        "QuestionnaireResponse.item.item.answer.valueCoding.code",
        "QuestionnaireResponse.item.item.answer.valueBoolean"
      ),
    },
    administrations: {
      prescriptionCode: to("Obat di resep", "MedicationAdministration.request.reference"),
      startedAt: to("", "MedicationAdministration.effectivePeriod.start"),
      endedAt: to("", "MedicationAdministration.effectivePeriod.end"),
      dose: to("", "MedicationAdministration.dosage.dose.value"),
      status: to("", "MedicationAdministration.status"),
      note: to("", "MedicationAdministration.note.text"),
    },
    // Alkes
    devices: {
      code: to("KFA 83", "Device.type.coding.code"),
      name: to("", "Device.type.coding.display", "Device.deviceName.name"),
      quantity: to("", "DeviceDispense.quantity.value"),
      dispensed: to("Ya: DeviceDispense dibuat", "DeviceDispense.status"),
      orderedAt: to("", "DeviceRequest.authoredOn"),
      preparedAt: to("", "DeviceDispense.whenPrepared"),
      handedOverAt: to("", "DeviceDispense.whenHandedOver"),
      usage: to("", "DeviceUseStatement.status"),
      usedFrom: to(
        "",
        "DeviceUseStatement.timingPeriod.start",
        "DeviceRequest.occurrencePeriod.start"
      ),
      usedUntil: to(
        "",
        "DeviceUseStatement.timingPeriod.end",
        "DeviceRequest.occurrencePeriod.end"
      ),
      lotNumber: to("", "Device.lotNumber"),
      serialNumber: to("", "Device.serialNumber"),
      manufacturer: to("", "Device.manufacturer"),
      note: to("", "DeviceUseStatement.note.text", "DeviceDispense.note.text"),
    },
    // Diet
    dietIntent: to("", "NutritionOrder.intent"),
    dietOrderedAt: to("", "NutritionOrder.dateTime"),
    dietItems: {
      type: to(
        "Jenis diet, zat gizi, atau pantangan",
        "NutritionOrder.oralDiet.type.coding.code",
        "NutritionOrder.oralDiet.nutrient.modifier.coding.code",
        "NutritionOrder.excludeFoodModifier.coding.code"
      ),
      ...codeName("SNOMED CT", "NutritionOrder.oralDiet.type"),
      amount: to("Hanya zat gizi", "NutritionOrder.oralDiet.nutrient.amount.value"),
      unit: to("UCUM", "NutritionOrder.oralDiet.nutrient.amount.code"),
    },
    dietInstruction: to("", "NutritionOrder.oralDiet.instruction"),
    // Pulang
    dischargeDisposition: to("", "Encounter.hospitalization.dischargeDisposition.coding.code"),
    dischargeNote: to("", "Encounter.hospitalization.dischargeDisposition.text"),
    dischargeCondition: to("SNOMED CT", "Condition.code.coding.code"),
    prognosis: to("SNOMED CT", "ClinicalImpression.prognosisCodeableConcept.coding.code"),
    prognosisSummary: to("SNOMED CT 20481000", "ClinicalImpression.summary"),
    educations: to("SNOMED CT, satu Procedure per edukasi", "Procedure.code.coding.code"),
    dischargeCriteria: to("Kode Kemenkes OC000055", "Observation.valueCodeableConcept.coding.code"),
    dischargePlan: to("Kategori SNOMED CT 736372004", "CarePlan.description"),
    followUp: to("SNOMED CT", "ServiceRequest.code.coding.code"),
    followUpDate: to("", "ServiceRequest.occurrenceDateTime"),
    followUpInstruction: to("", "ServiceRequest.patientInstruction"),
    ambulance: to("AMB", "ServiceRequest.locationCode.coding.code"),
    admissionOrder: to("Surat Perintah Rawat Inap", "ServiceRequest.orderDetail.text"),
    admissionNote: to("Surat Perintah Rawat Inap", "ServiceRequest.note.text"),
    hospitalCourse: to("Resume Medis, bagian LOINC 8648-8", "Composition.section.text.div"),
  };
  return fields;
})();
