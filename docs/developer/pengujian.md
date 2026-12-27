# Pengujian

```bash
npx playwright install chromium   # sekali saja, untuk e2e
npm test
```

Test memakai staging dan DICOM Router tiruan, `.env` dan pengaturan tersimpan tidak dibaca, dan koneksi selain ke komputer sendiri ditolak (unit dan integrasi).

`tests/integration/services/simulator/simulation/simulationService.test.ts` memutus jawaban staging dan mematikan aplikasi di
tengah pengiriman, lalu memastikan tidak ada data ganda. Staging tiruannya menyimpan data dan bisa dicari seperti aslinya;
gangguannya diatur lewat opsi `broken` dan `search` di `fakeStaging.ts`.

Isian baru tanpa mapping, atau mapping yang tidak cocok dengan request-nya, menggagalkan `tests/unit/public/mapping.test.ts`.
Isi contohnya ada di `tests/support/fixtures/fullForms.ts`.

`tests/unit`, `tests/integration`, dan `tests/e2e` hanya berisi berkas test dan mengikuti susunan `src/`. Pendukungnya di
`tests/support/`: `env/`, `guards/` (penolak koneksi luar), `fakes/` (server tiruan), `fixtures/` (isi form), dan `e2e/`.

Setiap berkas test punya kepala `Unit|Integrasi|E2E`, `Cakupan`, dan `Di luar cakupan`. Tepat di atas setiap test ada
kategori dan alasannya, mis. `// Security: rahasia tidak boleh tampil di layar.`

Gambar README dibuat `tests/support/e2e/screenshots.ts` (`npm run screenshots`). Jalankan lagi setelah tampilan berubah.
