# Simulator SATUSEHAT

- Baca `docs/developer/README.md` dan ADR 0001 sebelum mengubah susunan, dan ADR 0002 sebelum mengubah alur Kirim.
- Tidak ada sambungan ke database SIMRS. Datanya dari form dan staging saja.
- Isian baru di form harus ditulis juga di `public/mapping.js` (resource dan field FHIR-nya).
- Kirim selalu ke staging dengan identitas uji. Produksi hanya boleh dibaca (Get): jangan membuat client yang bisa menulis ke produksi atau mengirim isi identitas form.
- Jangan mencetak isi `.env` atau `storage/settings.json`, atau memasukkan data pasien asli ke test, log, dan dokumen.
- Route tipis, aturan di service, input lewat skema Zod di `src/requests`.
- EasyUI merender HTML mentah: setiap `formatter` harus memakai `escapeHtml`.
- Sebelum selesai: `npm run typecheck && npm run lint && npm run format:check && npm test`.
