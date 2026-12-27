# Data dan waktu yang harus dicatat SIMRS untuk SATUSEHAT

Untuk perancang SIMRS: jam apa yang harus disimpan, artinya apa, dan masuk ke mana di SATUSEHAT.

Dicek 27 Desember 2026 terhadap contoh request resmi (Postman) dan playbook Kemenkes:

| Playbook | Versi | Tanggal |
| :-- | :-- | :-- |
| [Resume Medis Rawat Jalan](https://satusehat.kemkes.go.id/platform/docs/id/interoperability/rme-rawat-jalan/) | v7.0 | 10 Januari 2026 |
| [Pelayanan IGD](https://satusehat.kemkes.go.id/platform/docs/id/interoperability/igd/) | v6.1 | 12 November 2026 |
| [Pelayanan Rawat Inap](https://satusehat.kemkes.go.id/platform/docs/id/interoperability/rawat-inap-new/) | v6.0 | 10 Januari 2026 |

## Aturan umum

Dari Kemenkes:

- Jam dikirim dalam UTC. WIB dikurangi 7 jam, WITA 8, WIT 9. Contoh: 17.35 WIB menjadi `2023-08-23T10:35:00+00:00`.
- Tanggal tidak boleh sebelum 3 Juni 2014.

Saran untuk SIMRS, bukan aturan tertulis Kemenkes:

- Simpan tanggal **dan** jam dalam satu kolom `DATETIME`. Kolom `DATE` membuat jamnya hilang.
- Pisahkan **jam kejadian** (kapan tindakan dilakukan) dari **jam input** (kapan diketik). Yang dikirim adalah jam kejadian.
- Isi jam lewat tombol saat kejadiannya, mis. "Panggil pasien" atau "Serahkan obat", bukan diketik belakangan.
- Tolak jam di masa depan dan jam yang terbalik. Playbook tidak menuliskan aturan ini, tetapi simulator menolaknya.

## Jam kunjungan

`Encounter.statusHistory` menyimpan jam mulai dan selesai setiap status. Jam selesai satu status sama dengan jam mulai
status berikutnya, jadi SIMRS cukup menyimpan jam mulainya.

| Kejadian | Rawat jalan | IGD | Rawat inap |
| :-- | :-- | :-- | :-- |
| Pasien datang, belum bertemu dokter | `arrived` | `arrived` | |
| Menunggu kamar | | | `planned` |
| Triase | | `triaged` | |
| Mulai dilayani | `in-progress` | `in-progress` | `in-progress`, saat masuk kamar |
| Pasien pulang | `finished` | `finished` | `finished` |

- `Encounter.period.start` adalah jam datang, `period.end` jam pulang. Untuk rawat inap, simulator memakai jam masuk kamar.
- IGD menjadi observasi: kelas `EMER` ditutup dan `OBSENC` dimulai pada jam yang sama (`classHistory`).
- Pindah ruang: lokasi lama ditutup dan lokasi baru dimulai pada jam yang sama (`location.period`).
- Ganti DPJP: dokter lama ditutup, dokter baru dimulai (`participant.period`). Rawat bersama tidak menutup dokter pertama.

Contoh rawat jalan:

| Jam | Kejadian | Yang dikirim |
| :-- | :-- | :-- |
| 08.00 | Pasien mendaftar | Encounter `arrived` |
| 08.20 | Perawat mengukur tanda vital | Observation |
| 08.30 | Masuk ruang dokter | Encounter `in-progress` |
| 08.32 | Dokter meminta lab | ServiceRequest |
| 08.40 | Darah diambil | Specimen |
| 09.10 | Hasil keluar dari lab | Observation, DiagnosticReport |
| 09.20 | Dokter menegakkan diagnosis dan menulis resep | Condition, MedicationRequest |
| 09.35 | Obat siap | MedicationDispense, `whenPrepared` |
| 09.40 | Obat diserahkan, pasien pulang | MedicationDispense, `whenHandedOver`, lalu Encounter `finished` |

## Jam setiap data

**Wajib** berarti kolom jamnya bertanda `*` di playbook atau halaman resource-nya. Yang lain tetap sebaiknya disimpan, karena selalu
ada di contoh request resmi atau tabel variabelnya.

| Kejadian yang dicatat | Kolom SATUSEHAT | Wajib | Isian di simulator | Bila kosong |
| :-- | :-- | :-- | :-- | :-- |
| Datang, triase, dilayani, pulang | `Encounter.period`, `statusHistory` | Ya | Pendaftaran | Ditolak |
| Anamnesis dicatat | `Condition.recordedDate`, `AllergyIntolerance.recordedDate`, `MedicationStatement.dateAsserted` | | Jam anamnesis | Jam dilayani |
| Keluhan atau penyakit mulai | `Condition.onsetDateTime` | | Mulai | Tidak dikirim |
| Tanda vital, nyeri, skrining diukur | `Observation.effectiveDateTime`, `issued` | `issued` | Jam periksa | Jam dilayani |
| Lab diminta | `ServiceRequest.authoredOn` | | Jam permintaan | Jam dilayani |
| Spesimen diambil | `Specimen.collection.collectedDateTime` | | Jam ambil | Jam permintaan |
| Spesimen difiksasi | `Specimen.processing.timeDateTime` | | Jam fiksasi | Tidak dikirim |
| Spesimen dikirim | `Specimen.extension` TransportedTime | | Jam kirim | Tidak dikirim |
| Spesimen diterima lab | `Specimen.receivedTime` | | Jam terima lab | Jam ambil |
| Spesimen diolah | `Specimen.processing.timeDateTime` | | Jam olah spesimen | Jam terima lab |
| **Hasil lab keluar dari laboratorium** | `Observation.effectiveDateTime` | | Jam hasil keluar | Jam selesai |
| **Hasil lab diterima unit pengirim** | `Observation.issued` | Ya | Jam hasil diterima | Jam hasil keluar |
| Radiologi diminta | `ServiceRequest.authoredOn` | | Jam permintaan | Jam dilayani |
| Radiologi dikerjakan | `ServiceRequest.occurrenceDateTime`, `ImagingStudy.started` | Ya | Jam periksa | Jam permintaan |
| Hasil bacaan radiologi keluar | `Observation.issued`, `DiagnosticReport.issued` | Ya | Jam hasil | Jam selesai |
| Puasa mulai dan berakhir | `Procedure.performedPeriod` | | Mulai puasa | Jam ambil |
| Diagnosis ditegakkan | `Condition.recordedDate` | | Jam diagnosis | Jam dilayani |
| Tindakan diminta | `ServiceRequest.authoredOn` | | Jam permintaan | Jam dilayani |
| Tindakan dan operasi, mulai dan selesai | `Procedure.performedPeriod` | | Jam mulai, jam selesai | Jam dilayani; operasi ditolak |
| Resep ditulis | `MedicationRequest.authoredOn` | | Jam resep ditulis | Jam dilayani |
| Resep dikaji apoteker | `QuestionnaireResponse.authored` | Ya (IGD) | Jam dikaji | Jam resep ditulis |
| Obat selesai disiapkan | `MedicationDispense.whenPrepared` | | Jam disiapkan | Jam diserahkan |
| Obat diserahkan ke pasien | `MedicationDispense.whenHandedOver` | | Jam diserahkan | Jam selesai |
| Obat diberikan petugas (IGD, ranap) | `MedicationAdministration.effectivePeriod` | | Jam mulai, jam selesai | Ditolak |
| Alkes diminta, disiapkan, diserahkan | `DeviceRequest.authoredOn`, `DeviceDispense.whenPrepared`, `whenHandedOver` | | Tab Alkes | Jam dilayani, jam selesai |
| Alkes dipakai, mulai dan selesai | `DeviceUseStatement.timingPeriod` | | Mulai dan selesai dipakai | Jam selesai |
| Diet diminta | `NutritionOrder.dateTime` | Ya (rajal, ranap) | Jam diminta | Jam dilayani |
| Resume medis dibuat | `Composition.date` | Ya | Otomatis | Jam selesai |
| Kontrol berikutnya | `ServiceRequest.occurrenceDateTime` | Ya | Tanggal tindak lanjut | Ditolak bila ada tindak lanjut |

Puasa, pengkajian resep, dan pemberian obat boleh tidak ada sama sekali. Tabel ini berlaku bila datanya dikirim.

## Data wajib selain waktu

| Data | Yang harus dimiliki SIMRS |
| :-- | :-- |
| Pasien | Nomor IHS, didapat dari NIK |
| Dokter dan petugas | Nomor IHS, didapat dari NIK |
| Poli, ruang, kamar | ID Location yang sudah didaftarkan ke SATUSEHAT |
| Rumah sakit | ID Organization |
| Kunjungan | Nomor registrasi, jenis (rajal, IGD, ranap), diagnosis saat selesai |
| Diagnosis | Kode ICD-10 dan satu diagnosis primer |
| Keluhan, riwayat | Kode SNOMED CT |
| Alergi | Kategori, kode (KFA atau SNOMED CT), dan reaksinya |
| Tindakan | Kode ICD-9-CM dan pelaksananya |
| Lab | Kode LOINC permintaan dan hasil, jenis spesimen (SNOMED CT), satuan UCUM, dokter peminta |
| Radiologi | Kode LOINC, modalitas, nomor accession, kesimpulan |
| Obat | Kode KFA (93 untuk obat yang diserahkan), nomor resep, aturan pakai |
| Alkes | Kode KFA alkes |

Simpan juga **ID balasan SATUSEHAT** untuk setiap data yang terkirim (jenis resource, ID, jam kirim). ID itu dibutuhkan untuk
memperbarui (PUT) dan merujuk data, mis. hasil lab ke permintaannya.

## Field setiap data

Resource dan field FHIR setiap isian ada di tab **Mapping Field** pada simulator, bisa diunduh sebagai CSV.
