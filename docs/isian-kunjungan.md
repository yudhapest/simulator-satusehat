# Isian kunjungan

Setiap tab di form, resource FHIR yang dibuatnya, dan cara mengisi kodenya.

Arti setiap jam, data yang wajib, dan kolom yang perlu disiapkan di SIMRS ada di [Data dan waktu untuk SATUSEHAT](panduan-waktu-simrs.md).

Urutannya mengikuti panduan Kemenkes **Rawat Jalan v7.0**, **IGD v6.1**, dan **Rawat Inap v6.0**, serta contoh request resminya. Bagian yang kosong tidak dikirim.

| Tab | Data | Resource | Kode |
| :-- | :-- | :-- | :-- |
| **Pendaftaran** | Pasien, dokter, poli, jam kunjungan | Encounter | |
| | Jenis layanan, pasien baru atau lama, HealthcareService | Encounter | Pilihan |
| | Kelas, asal pasien, ruang tunggu, pindah ruang, dokter lain | Encounter | Pilihan |
| **Triase** (IGD) | Kedatangan, ABCDE, kategori | Observation, Procedure, Composition | Otomatis |
| | Skrining umum, batuk, dan gizi; skor Norton | Observation, QuestionnaireResponse | Pilihan |
| **Anamnesis** | Keluhan, riwayat pribadi | Condition | SNOMED CT |
| | Riwayat keluarga | FamilyMemberHistory | SNOMED CT |
| | Alergi | AllergyIntolerance | KFA atau SNOMED CT |
| | Riwayat pengobatan | MedicationStatement | KFA |
| | Riwayat perjalanan penyakit | ClinicalImpression | Otomatis |
| **Pemeriksaan** | Tanda vital, kesadaran, head to toe | Observation | Otomatis |
| | Nyeri (NRS, Wong-Baker, NIPS), risiko jatuh (Morse, Humpty Dumpty, Edmonson) | Observation | Pilihan |
| | Status psikologis, skor ADL (ranap) | Observation | Pilihan |
| | Rencana rawat, instruksi medik | CarePlan | Otomatis |
| | Tujuan perawatan dan targetnya | Goal | LOINC |
| | Kondisi harian (ranap) | Condition | SNOMED CT |
| **Laboratorium** | Puasa | Procedure | Otomatis |
| | Permintaan, spesimen, hasil, laporan | ServiceRequest, Specimen, Observation, DiagnosticReport | LOINC, satuan UCUM |
| **Radiologi** | Status hamil, puasa, alergi kontras | Observation, Procedure, AllergyIntolerance | Pilihan, KFA |
| | Permintaan, hasil bacaan, laporan | ServiceRequest, Observation, DiagnosticReport | LOINC |
| **Diagnosis** | Diagnosis, diagnosis kerja, dan banding | Condition | ICD-10 |
| | Rasional klinis | ClinicalImpression | Otomatis |
| | Penilaian risiko | RiskAssessment | SNOMED CT |
| **Tindakan** | Permintaan dan tindakan | ServiceRequest, Procedure | ICD-9-CM |
| | Hasil EKG dan ekokardiografi | Observation | Pilihan |
| | Laporan tindakan | Composition | Otomatis |
| **Operasi** | Tindakan, laporan operasi | Procedure, Composition | ICD-9-CM |
| | Komplikasi, temuan | Condition | ICD-10 |
| **Farmasi** | Resep | MedicationRequest | KFA 92 atau 93 |
| | Obat racikan dan bahannya | MedicationRequest, MedicationDispense | KFA 91 (d.t.d.), 92, 93 |
| | Pengkajian resep | QuestionnaireResponse | Pilihan |
| | Pemberian obat | MedicationAdministration | Obat di resep |
| | Penyerahan obat | MedicationDispense | KFA 93 |
| **Alkes** | Alat, permintaan, penyerahan, pemakaian | Device, DeviceRequest, DeviceDispense, DeviceUseStatement | KFA |
| **Diet** | Jenis diet, zat gizi, pantangan, anjuran | NutritionOrder | SNOMED CT |
| **Pulang** | Cara pulang | Encounter | Pilihan |
| | Kondisi pulang, prognosis | Condition, ClinicalImpression | Pilihan |
| | Edukasi, tindak lanjut, rujukan, surat perintah rawat inap | Procedure, ServiceRequest | Pilihan |
| | Rencana pemulangan | Observation, CarePlan | Pilihan |
| | Resume medis, disusun otomatis dari yang sudah dikirim | Composition | Otomatis |

## Cara mengisi

Isian dibatasi supaya bentuknya sesuai SATUSEHAT:

| Isian | Cara mengisi |
| :-- | :-- |
| Tanggal dan jam | Dari kalender, tidak bisa diketik. Tanggal di masa depan atau sebelum tahap sebelumnya tidak bisa dipilih |
| Tanda vital, dosis, jumlah | Hanya angka; koma diubah menjadi titik. Kali per hari dan lama hari hanya angka bulat |
| ICD-10 | Dipilih dari WHO bila kuncinya sudah diatur, atau diketik |
| ICD-9-CM, LOINC, satuan UCUM | Diketik |
| SNOMED CT | Dipilih dari daftar kode umum di aplikasi, atau diketik |
| KFA obat dan alkes | Dipilih dari katalog KFA di staging, atau diketik |
| Kode permintaan pada hasil lab | Dipilih dari permintaan yang sudah diisi |

Data klinis dikirim mulai status **Dilayani**. Diagnosis, penyerahan obat dan alkes, serta isi tab Pulang dikirim saat status **Selesai**.

Aturan pakai seperti "bila perlu" dikirim sebagai teks: dosis, kali per hari, dan lama hari boleh kosong.

Obat kronis bisa diserahkan dua kali dari satu resep: isi **Hari diserahkan dulu**, mis. 7 dari 30 hari.

## Yang tidak dibuat

Dibandingkan dengan contoh request resmi SATUSEHAT (Postman) untuk rawat jalan, IGD, dan rawat inap, yang tidak dibuat:

- Data induk: Organization, Location (termasuk status tempat tidur), pendaftaran Patient, dan RelatedPerson.
- Stok dan pengantaran barang (SupplyRequest, SupplyDelivery).
- ServiceRequest untuk Modality Worklist, karena dibuat DICOM Router.
- Bentuk Bundle. Setiap resource dikirim sendiri-sendiri.
- Kolom tambahan yang tidak wajib, mis. kode kedua (KPTL), lokasi tubuh pada tanda vital, dan komposisi obat jadi.
- Program lain seperti ibu hamil (ANC), TB, HIV, imunisasi, dan klaim BPJS.
