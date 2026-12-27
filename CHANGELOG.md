# Catatan perubahan

Penomoran mengikuti [Semantic Versioning](https://semver.org/lang/id/).

## 1.0.0 - 27 Desember 2026

Versi pertama.

- Form kunjungan rawat jalan, IGD, dan rawat inap, dari pendaftaran sampai pulang.
- **Lihat Request**: menyusun dan memeriksa request FHIR R4 tanpa mengirim.
- **Kirim ke Staging**: pengiriman bertahap dengan identitas uji, yang bisa dilanjutkan setelah terputus tanpa mengirim
  data yang sama dua kali.
- Request dan response setiap langkah, tersimpan di Daftar Kunjungan dan Riwayat.
- **Mapping Field**: resource dan field FHIR setiap isian, bisa diunduh sebagai CSV.
- **Get**: pasien, dokter, lokasi, Encounter, obat, dan alkes dari SATUSEHAT.
- ICD-10 resmi dari WHO ICD API.
- **Uji PACS** lewat DICOM Router.
- Lisensi MIT, dengan ikon aplikasi buatan sendiri.
