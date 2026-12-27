# Dokumen pengembang

Susunan dan penamaan mengikuti project `web-simrs-fastify` (bab Arsitektur, Route dan validasi, dan Pengujian).
Perbedaannya ada di ADR 0001.

```text
layar (public/) -> routes -> services/simulator/<modul> -> services/simulator/shared -> SDK SATUSEHAT
                      |
                 requests (skema Zod, dipakai route dan service)
```

Ketergantungan hanya searah. `shared/` tidak mengambil apa pun dari modul lain, `history/` hanya dari `shared/`, dan service
tidak mengenal route atau plugin. Dijaga `tests/unit/support/conventions.test.ts`.

| Folder | Isi |
| :-- | :-- |
| `src/app.ts`, `src/server.ts` | `buildApp()` merakit aplikasi, `server.ts` hanya menyalakan |
| `src/config/env.ts` | Validasi `.env` saat start |
| `src/plugins/` | Keamanan, view, layanan simulasi (dimuat otomatis) |
| `src/routes/` | Route tipis; nama folder menjadi awalan URL |
| `src/requests/` | Skema Zod untuk input dan jawaban |
| `src/services/simulator/settings/` | Pengaturan dari layar (`storage/settings.json`) dan tes koneksinya. Menyimpan memanggil `restart()` di `server.ts` |
| `src/services/simulator/simulation/` | Aturan pemeriksaan, alur kirim, identitas uji |
| `.../simulation/visitFlow.ts` | Tahap Encounter untuk rajal, IGD, dan ranap; memanggil alur per bagian |
| `.../simulation/*Flow.ts` | Resource per bagian: triase, anamnesis, nyeri dan risiko jatuh, lab, radiologi, operasi, tindakan, farmasi, alkes, diet, pulang. `assessmentFlow.ts` berisi skrining, status fungsional, tujuan perawatan, rasional klinis, dan risiko. Alat bersamanya di `flowContext.ts`, obat dan racikan di `medicationParts.ts` |
| `.../simulation/resumeFlow.ts` | Resume Medis. Isinya dari opsi `section` pada setiap `post()`, dicatat `stepRunner.ts` |
| `.../simulation/simulationService.ts` | Pintu masuk: periksa, kirim, melanjutkan, dan membuka lagi kunjungan |
| `.../simulation/stepRunner.ts` | Menjalankan langkah. Yang sudah terkirim (tabel `staging_visit` di riwayat) dilewati, yang isinya berubah dikirim sebagai PUT. Kemajuannya dilaporkan lewat `onProgress` |
| `.../simulation/lostStep.ts` | Mencari langkah yang jawabannya hilang, supaya tidak terkirim dua kali (ADR 0002) |
| `.../simulation/visitRules.ts`, `clinicalRules.ts`, `treatmentRules.ts`, `assessmentRules.ts` | Aturan pemeriksaan sebelum dikirim; alat bersamanya di `rowRules.ts` |
| `src/requests/simulator/clinicalTerms.ts`, `assessmentTerms.ts` | Kode resmi dan nama resminya. Skema isian di `clinicalRequest.ts`, `careSettingRequest.ts`, dan `assessmentRequest.ts`, tampilannya di `public/clinical.js` |
| `.../simulation/registrationNumber.ts` | Nomor registrasi urut per hari. Urutan terakhir dibaca `historyService.ts` dari riwayat Kirim |
| `src/services/simulator/shared/` | Dipakai lebih dari satu modul: sambungan SATUSEHAT (`satuSehatTarget.ts`), pesan galatnya, pencatat request, katalog KFA, dan bentuk kunjungan tersimpan (`stagingVisit.ts`) |
| `src/services/simulator/dicom/` | Uji PACS: C-ECHO, C-STORE gambar buatan, dan hasil bacaan yang merujuk ImagingStudy |
| `src/services/simulator/staging/` | Tombol Get: data staging dan katalog KFA ke SQLite dalam memori (hanya membaca) |
| `src/services/simulator/icd/` | ICD-10 versi 2010 dari WHO ICD API |
| `src/services/simulator/history/` | Riwayat dan kunjungan yang sudah dikirim, di SQLite (`storage/history.sqlite`) |
| `public/mapping.js` | Resource dan field FHIR setiap isian. Ditampilkan `mappingView.js`, diperiksa `tests/unit/public/mapping.test.ts` terhadap request yang sebenarnya |
| `public/codes.js` | Pemilih kode dan daftar SNOMED CT umum |
| `public/visitForm.js` | Form kunjungan: isian dan tabelnya |
| `public/visitResult.js` | Request dan response setiap langkah |
| `public/visitSend.js` | Lihat Request, Kirim, dan keterangan kunjungan di kiri bawah |
| `public/visitList.js`, `history.js` | Daftar Kunjungan dan tab Riwayat |
| `public/*.js` lain, `src/views/` | Halaman EasyUI; `common.js` berisi `escapeHtml` dan alat bersama, `fields.js` isian angka dan tanggal, `formGrid.js` tabel isian. Setiap berkas berbagi lewat `window.App`, jadi urutannya di `index.edge` penting |

## Penamaan

| Bagian | Aturan |
| :-- | :-- |
| Berkas, variabel, field, segmen URL | camelCase, bahasa Inggris. Teks yang dibaca pengguna dan komentar berbahasa Indonesia |
| Method service | Diawali kata kerja: `getSavedForm`, `listStagingVisits` |
| Fungsi murni penghasil nilai | Boleh kata benda: `concept`, `referenceRange`, `nextRegistrationNumber`. Penguji ya atau tidak diawali `is`, `has`, atau `uses` |
| Class galat | Diakhiri `Error` |
| Skema Zod | Input diakhiri `Schema`, jawaban route diakhiri `Response` |
| URL | Data tabel di `/<resource>/datagrid`, ubah memakai `PUT`. Nama aksi hanya untuk sistem luar: `send`, `check`, `pull`, `test` |

Dijaga `tests/unit/support/conventions.test.ts` dan `tests/integration/routes/routeNaming.test.ts`.

- [Pengujian](pengujian.md)
- [ADR 0001: perbedaan dari blueprint](adr/0001-perbedaan-dari-blueprint.md)
- [ADR 0002: pengiriman yang tahan putus](adr/0002-pengiriman-tahan-putus.md)

## Memperbarui SDK

```bash
cd ../satusehat && npm pack --pack-destination ../simulator-satusehat/vendor
cd ../simulator-satusehat && npm install ./vendor/digitalmedika-satusehat-<versi>.tgz
```
