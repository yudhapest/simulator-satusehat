# Simulator SATUSEHAT

**Coba integrasi SIMRS ke SATUSEHAT Kemenkes sebelum menulis kodenya.** Isi kunjungan rawat jalan, IGD, atau rawat inap
di form, lihat request FHIR R4 yang dihasilkan, periksa kesalahannya, lalu kirim ke staging.

Versi 1.0.0 · [Catatan perubahan](CHANGELOG.md) · [Menjalankan](#menjalankan) · [Isian kunjungan](docs/isian-kunjungan.md) · [Pertanyaan umum](#pertanyaan-umum) · [Lisensi MIT](#lisensi)

![Form kunjungan Simulator SATUSEHAT dengan field FHIR Encounter di bawah setiap isian](docs/images/form-kunjungan.png)

Dibuat untuk pengembang SIMRS dan RME, tim IT rumah sakit dan klinik, serta siapa pun yang sedang mempelajari
interoperabilitas SATUSEHAT.

> Proyek ini tidak resmi dan tidak berafiliasi dengan Kementerian Kesehatan. Acuan utamanya tetap
> [dokumentasi SATUSEHAT](https://satusehat.kemkes.go.id/platform/docs/id/).

## Yang bisa dilakukan

### Melihat request dan response FHIR setiap langkah

Setiap POST dan PUT tampil berurutan, lengkap dengan alamat, isi, status HTTP, dan jawaban server. **Lihat Request**
menyusunnya di komputer sendiri tanpa mengirim apa pun.

![Request dan response POST Encounter ke staging SATUSEHAT berdampingan](docs/images/request-response.png)

### Mengetahui isian SIMRS masuk ke field FHIR mana

Ratusan pasangan isian, resource, dan field FHIR dalam satu daftar yang bisa dicari dan diunduh sebagai CSV, siap dipakai
sebagai bahan rancangan SIMRS.

![Daftar mapping isian SIMRS ke resource dan field FHIR SATUSEHAT](docs/images/mapping-field.png)

### Menemukan kesalahan sebelum mengirim

Nomor IHS yang kosong, kode ICD-10 yang salah bentuk, dan urutan jam yang terbalik dijelaskan dalam bahasa Indonesia.

![Daftar masalah data kunjungan sebelum dikirim ke SATUSEHAT](docs/images/pemeriksaan-data.png)

### Mencoba alur klinis yang lengkap

Triase, anamnesis, tanda vital, laboratorium, radiologi, diagnosis, tindakan, operasi, farmasi, alkes, diet, sampai Resume
Medis. Isian yang tampil mengikuti jenis pasiennya.

| Triase IGD | Laboratorium |
| :-- | :-- |
| ![Form triase IGD dengan kode LOINC dan SNOMED CT](docs/images/igd-triase.png) | ![Permintaan, spesimen, dan hasil laboratorium dengan kode LOINC](docs/images/laboratorium.png) |

### Dan juga

- **Kirim ke Staging** bertahap dengan identitas uji, dan bisa dilanjutkan setelah koneksi terputus.
- **Get** untuk mengambil pasien, dokter, lokasi, obat, dan alkes (KFA) dari SATUSEHAT.
- **ICD-10 resmi** dari WHO, dan **Uji PACS** lewat DICOM Router.

Datanya hanya dari form dan SATUSEHAT. Tidak ada sambungan ke database SIMRS. Semua gambar di atas memakai data karangan.

## Menjalankan

Butuh Node.js 24 atau lebih baru.

```bash
npm install
npm run dev
```

Buka <http://127.0.0.1:3100>. Tanpa pengaturan apa pun, **Lihat Request** sudah bisa dipakai. Untuk Get dan Kirim, isi
kredensial staging di [Pengaturan](#pengaturan).

| Perintah | Kegunaan |
| :-- | :-- |
| `npm run dev` | Menjalankan, dan memuat ulang setiap kode berubah |
| `npm run build` lalu `npm start` | Menjalankan hasil build |
| `npm test` | Semua test. Test layar butuh `npx playwright install chromium` sekali |
| `npm run screenshots` | Membuat ulang gambar di `docs/images` dari data karangan |
| `npm run typecheck`, `npm run lint`, `npm run format:check` | Pemeriksaan kode, sama dengan yang di CI |

## Memakai

1. Tekan **Kunjungan Baru**, pilih jenis pasien, lalu isi formnya dengan **data karangan**.
2. Tekan **Lihat Request** untuk memeriksa. Request setiap langkah tampil di tab Request.
3. Tekan **Kirim ke Staging**. Form diperiksa lagi, lalu Anda diminta menyetujui sebelum ada yang terkirim.

| Tab | Isi |
| :-- | :-- |
| **Simulasi Kunjungan** | Daftar kunjungan, form, serta request dan response tiap langkah |
| **Data Staging** (atau **Data Produksi**) | Pasien, Practitioner, Location, Obat, Alkes, dan Encounter di server yang dipilih |
| **Mapping Field** | Resource dan field FHIR setiap isian |
| **Riwayat** | Hasil Lihat Request dan Kirim sebelumnya |

Isi setiap tab form dan kode yang dipakai ada di [Isian kunjungan](docs/isian-kunjungan.md). Arti setiap jam dan kolom yang
perlu disiapkan di SIMRS ada di [Data dan waktu untuk SATUSEHAT](docs/panduan-waktu-simrs.md).

### Daftar Kunjungan

Berisi kunjungan yang sudah dikirim ke staging dari komputer ini. Klik salah satu untuk membuka lagi isinya, melihat
request dan response-nya, lalu melanjutkannya. Kunjungan yang belum pernah dikirim tidak disimpan.

- Yang tampil lebih dulu adalah kunjungan yang terakhir dikirim **Hari ini**. Pilihan lain: Kemarin, 7 hari terakhir,
  Pilih tanggal, dan Semua tanggal.
- **Hapus** membuang kunjungan yang sedang dibuka dari daftar di komputer ini. Data yang sudah terkirim tetap ada di
  staging, dan catatannya tetap ada di tab Riwayat.
- Nomor registrasi dibuat otomatis: `P` + tahun, bulan, tanggal + urutan hari itu, mis. `P2612270001`. Nomor terpakai
  setelah kunjungannya dikirim. Di staging nomornya diganti nomor uji (`SIM-...`).

### Tombol Get

Pasien, Dokter, dan Poli di form bisa dipilih langsung dari SATUSEHAT. Karena SATUSEHAT tidak bisa mendaftar semua orang, Get
di staging menampilkan 10 pasien dan 10 tenaga kesehatan uji resmi Kemenkes, ditambah yang ada di 100 Encounter pertama
organisasi Anda.

Obat dan alkes diambil dari katalog resmi KFA, jadi pengambilan pertama butuh beberapa detik. Klik dua kali untuk melihat
detail lengkapnya. Hasil Get hanya ada di memori dan hilang saat aplikasi berhenti.

## Mengirim bertahap

1. Status **Datang**: hanya pendaftaran yang dikirim.
2. Isi anamnesis dan data lain, ubah Status ke **Dilayani**, lalu Kirim lagi. Encounter-nya sama; hanya data baru dan
   yang berubah yang dikirim. Bila Status lupa diubah, aplikasi menawarkannya.
3. Status **Selesai**: diagnosis, data pulang, dan Resume Medis dikirim, lalu Encounter ditutup.

Status tidak bisa mundur; tekan **Kunjungan Baru** untuk memulai dari awal. Data yang dihapus dari form tetap ada di staging.

### Bila pengiriman terputus

Data di staging tidak bisa dihapus, jadi kemajuan dicatat sebelum dan sesudah setiap request. Kirim berikutnya melanjutkan
dari langkah yang gagal, juga setelah aplikasi mati di tengah.

Bila koneksi putus sebelum SATUSEHAT menjawab, datanya bisa sudah tersimpan. Kiri bawah menyebutnya **belum pasti**, dan
Kirim berikutnya mencarinya dulu di staging:

| Hasil pencarian | Yang dilakukan |
| :-- | :-- |
| Sudah ada | Tidak dikirim lagi |
| Belum ada | Dikirim |
| SATUSEHAT tidak bisa dihubungi | Tidak mengirim apa pun; coba lagi nanti |
| Tidak bisa dipastikan | Dikirim lagi, dengan catatan bahwa datanya mungkin ada dua |

Yang tidak selalu bisa dipastikan: alergi, riwayat keluarga, tujuan perawatan, serta penyerahan dan pemakaian alkes.
SATUSEHAT hanya bisa mencarinya per pasien, dan pasien uji dipakai banyak pihak.

## Alur rawat jalan, IGD, dan rawat inap

Encounter dibuat sekali (POST), lalu diperbarui (PUT) setiap tahapnya berubah. Tiap tahap di bawah diikuti data klinisnya.

| Tahap | Rawat jalan | IGD | Rawat inap |
| :-- | :-- | :-- | :-- |
| Datang | `arrived` | `arrived` | `planned` bila menunggu kamar |
| Triase | | `triaged`, lalu data triase | |
| Dilayani | `in-progress` | `in-progress` | `in-progress` sejak masuk kamar |
| Selama dirawat | Anamnesis, pemeriksaan, lab, radiologi, tindakan, resep | Sama, ditambah pemberian obat | Sama, ditambah pemberian obat |
| Pindah | | Kelas menjadi `OBSENC` bila diobservasi | Lokasi dan kelas baru |
| Pulang | Diagnosis, obat, rencana pulang, Resume Medis | Sama, ditambah Dokumen Triase | Sama, ditambah rencana pemulangan |
| Selesai | `finished` | `finished` | `finished` |

Pasien rawat jalan atau IGD yang lanjut dirawat: pilih tindak lanjut **Rawat inap di sini**. Aplikasi membuat Surat
Perintah Rawat Inap (ServiceRequest). Salin ID-nya dari Riwayat ke isian **ID surat perintah** pada kunjungan rawat inap.

## Pengaturan

Tombol **Pengaturan** di kanan atas mengatur tiga sambungan. Setiap tab punya **Test Koneksi**, dan perubahannya
berlaku setelah **Simpan** tanpa menjalankan ulang aplikasi.

| Tab | Isi |
| :-- | :-- |
| **SATUSEHAT** | Server staging atau produksi, dengan Organization ID, Client ID, dan Client secret masing-masing |
| **WHO ICD** | Kunci ICD API |
| **PACS / DICOM Router** | Alamat, port, dan AE title untuk Uji PACS |

Isinya disimpan di komputer ini saja (lihat [Keamanan data](#keamanan-data)). Secret yang sudah tersimpan tidak pernah
ditampilkan lagi.

Selama belum pernah menekan Simpan, isinya diambil dari `.env`. Sesudahnya `.env` tidak dipakai lagi untuk ketiga
bagian itu, jadi baris kredensial di sana boleh dihapus.

## Memakai ICD-10 resmi dari WHO

SATUSEHAT memakai ICD-10 versi 2010, dan WHO menyediakannya lewat ICD API.

1. Daftar di <https://icd.who.int/icdapi> dengan email sendiri, verifikasi emailnya, lalu buka **View API access key**.
2. Salin kuncinya ke Pengaturan, tab **WHO ICD**, lalu **Test Koneksi** dan **Simpan**.
3. Di bagian Diagnosis: **Pilih ICD-10** membuka daftar bab sampai kode, **Get Nama** mengganti kode dan nama yang
   sudah ada dengan yang resmi.

Yang dikirim ke WHO hanya kode diagnosis. Namanya berbahasa Inggris, dan WHO tidak menyediakan pencarian ICD-10
berdasarkan nama. Tanpa kredensial WHO, kode dan nama diagnosis diketik sendiri.

## Mapping isian ke FHIR

| Tempat | Yang tampil |
| :-- | :-- |
| Di bawah setiap isian | Semua resource dan field yang diisinya, satu per baris, mis. `Observation.valueQuantity.value`, lalu kode yang dipakai |
| Tombol **Mapping** di setiap tabel | Resource dan field setiap kolom tabel itu |
| Tab **Mapping Field** | Semua isian dalam satu daftar yang bisa dicari dan diunduh sebagai CSV |

Field ditulis tanpa nomor urut: `Encounter.location.location.reference` berarti `location[n].location.reference`.
Mapping ini diperiksa otomatis: setiap isian diubah satu per satu, lalu field yang disebut harus ikut berubah di request-nya.

## Uji PACS

1. Isi tab **PACS / DICOM Router** di Pengaturan.
2. Isi permintaan radiologi tanpa hasil, lalu Kirim ke Staging. Accession number dibuat otomatis.
3. Di tab Radiologi tekan **Uji PACS**: tes sambungan, kirim gambar uji, cari ImagingStudy, lalu kirim hasil bacaan.

Gambar ujinya buatan aplikasi dan memakai pasien uji. DICOM Router meneruskannya ke server Kemenkes yang diatur di
router itu, jadi pastikan routernya mengarah ke staging.

## Keamanan data

| Server | Get | Kirim |
| :-- | :-- | :-- |
| **Staging** | Bisa | Bisa, dengan identitas uji |
| **Produksi** | Bisa, menampilkan data asli | **Tidak bisa** |

Server yang dipakai tampil di kanan atas. Kirim dimatikan di produksi karena datanya percobaan dan tidak bisa dihapus dari
rekam medis asli.

Saat Kirim, pasien, dokter, lokasi, ruang tujuan pindah, dan nomor registrasi selalu diganti data uji. **Semua isian lain
terkirim apa adanya**, jadi isi dengan data karangan. Aplikasi menolak bila di sana tertulis nama pasien (juga sebagian,
mulai 4 huruf), nama lengkap dokter, nomor keduanya, atau 16 angka seperti NIK. Nama panggilan, alamat, dan nama keluarga
tidak terdeteksi, jadi baca dulu request-nya.

| Berkas di komputer ini | Isi |
| :-- | :-- |
| `storage/settings.json` | Pengaturan dan kredensial. Teks biasa, tidak dienkripsi |
| `storage/history.sqlite` | Riwayat dan kunjungan terkirim, dengan identitas yang sudah diganti data uji |

Keduanya hanya bisa dibuka akun Anda dan tidak ikut Git. Aplikasi ini tidak punya login, jadi hanya bisa dibuka dari
komputer ini.

## Batasan

- Lolos Lihat Request berarti sesuai aturan yang dikenal SDK. Server SATUSEHAT masih bisa menolak karena aturan lain.
- Kode ICD, LOINC, SNOMED CT, UCUM, dan KFA yang diketik diperiksa bentuknya saja, bukan keberadaannya.
- Pemeriksa, operator, petugas lab, radiologi, dan farmasi memakai dokter yang sama.
- Satu kunjungan hanya memuat satu laporan operasi, dan satu permintaan per kode LOINC laboratorium.
- Riwayat tidak dibersihkan otomatis. Menghapus `storage/history.sqlite` saat aplikasi berhenti juga menghapus Daftar
  Kunjungan dan urutan nomor registrasi.

## Pertanyaan umum

**Apakah butuh akun SATUSEHAT?** Tidak untuk Lihat Request dan Mapping Field. Untuk Get dan Kirim, butuh Organization ID,
Client ID, dan Client secret staging dari Kemenkes.

**Apakah bisa mengirim ke produksi?** Tidak. Produksi hanya bisa dibaca lewat Get.

**Resource FHIR apa saja yang dibuat?** Encounter, Condition, Observation, Procedure, Composition, ServiceRequest, Specimen,
DiagnosticReport, MedicationRequest, MedicationDispense, dan lainnya. Daftar lengkapnya ada di
[Isian kunjungan](docs/isian-kunjungan.md).

**Apakah lolos di sini pasti diterima SATUSEHAT?** Belum tentu. Baru Encounter, Condition, dan Observation yang sudah
terbukti diterima staging sungguhan; resource lain baru diuji dengan staging tiruan. Lihat [Batasan](#batasan).

**Apakah ini pengganti integrasi SIMRS?** Bukan. Ini alat belajar dan uji coba. Mapping dan contoh request-nya bisa dipakai
sebagai acuan saat menulis integrasi sendiri.

## Pengembangan

Fastify, Zod, Edge.js, EasyUI, dan SQLite bawaan Node, dengan TypeScript. Request FHIR disusun memakai SDK
`@digitalmedika/satusehat` yang disertakan di `vendor/`.

- [Dokumen pengembang](docs/developer/README.md): susunan folder, arah ketergantungan, dan penamaan
- [Pengujian](docs/developer/pengujian.md)
- [ADR 0001: perbedaan dari blueprint](docs/developer/adr/0001-perbedaan-dari-blueprint.md)
- [ADR 0002: pengiriman yang tahan putus](docs/developer/adr/0002-pengiriman-tahan-putus.md)

## Lisensi

Kode project ini berlisensi [MIT](LICENSE): bebas dipakai, diubah, dan dibagikan, selama pemberitahuan hak ciptanya
disertakan. Bagian pihak ketiga tetap memakai lisensinya sendiri:

| Bagian | Lisensi |
| :-- | :-- |
| EasyUI di `public/easyui` | [Freeware](public/easyui/license_freeware.txt): hanya untuk proyek nirlaba, dan tidak boleh dipakai instansi pemerintah. Selain itu butuh lisensi komersial dari jeasyui.com |
| Ikon FatCow "Farm-Fresh Web Icons" di `public/icons` | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |
| SDK `@digitalmedika/satusehat` di `vendor/` | MIT |

SATUSEHAT adalah milik Kementerian Kesehatan. Namanya dipakai di sini hanya untuk menyebut layanan yang dituju.
