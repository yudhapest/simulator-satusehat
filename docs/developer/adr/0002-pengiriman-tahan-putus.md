# ADR 0002: pengiriman yang tahan putus

## Masalah

Data di SATUSEHAT tidak bisa dihapus. Catatan pengiriman dulu baru disimpan setelah semua langkah selesai, sehingga:

- aplikasi yang mati di tengah kehilangan seluruh catatannya, dan Kirim berikutnya mengulang semuanya;
- POST yang jawabannya hilang dianggap belum terkirim, dan Kirim berikutnya membuat data kedua.

## Keputusan

1. **Catat sebelum dan sesudah setiap POST.** `stepRunner.ts` memanggil `onProgress`, dan `HistoryService.saveProgress`
   menyimpan riwayat dan kunjungannya dalam satu transaksi. Langkah yang jawabannya belum diterima dicatat sebagai `pending`.
2. **Cari dulu, baru kirim lagi.** `lostStep.ts` mencari langkah `pending` di SATUSEHAT sebelum Kirim berikutnya. Yang
   ditemukan dicatat sebagai terkirim (`state: "found"`).
3. **Kenali dari isinya.** Data dianggap sama bila semua isi request ada di hasil pencarian dan ID-nya belum tercatat.
   Pada 20 langkah yang pernah dikirim ke staging, SATUSEHAT menyimpan isinya tanpa perubahan.
4. **PUT tidak dicari.** Mengulangnya menghasilkan data yang sama.

Status 5xx, 408, dan koneksi putus berarti belum pasti. Penolakan 4xx lain berarti tidak tersimpan.

## Cara mencari

Diperiksa ke staging 27 Desember 2026. Encounter, Condition, dan Observation terbukti menemukan datanya. Resource lain baru
terbukti menerima bentuk pencariannya, karena belum pernah ada yang dikirim.

| Resource | Dicari menurut |
| :-- | :-- |
| Encounter, Specimen, Device | `identifier` buatan aplikasi |
| Sebagian besar resource lain | `encounter` |
| RiskAssessment | `subject` dan `encounter`; tanpa `subject` ditolak 400 |
| MedicationDispense, MedicationAdministration, MedicationStatement | `subject` dan `context` |
| AllergyIntolerance, FamilyMemberHistory, Goal, DeviceDispense, DeviceUseStatement | Pasien saja |

## Akibat

- Resource yang hanya bisa dicari menurut pasien tidak selalu bisa dipastikan, karena pasien uji dipakai banyak pihak dan
  hasilnya terpotong 100 data. Langkahnya dikirim lagi, dan pengguna diberi tahu.
- Selama pencarian gagal karena jaringan, tidak ada yang dikirim.
- Hasil bacaan dari Uji PACS dicatat per langkah, tetapi tidak dilanjutkan otomatis.
- SIMRS yang mengirim ke SATUSEHAT menghadapi masalah yang sama. Pola yang sama bisa dipakai di sana.
