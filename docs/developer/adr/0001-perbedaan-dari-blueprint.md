# ADR 0001: perbedaan dari blueprint

Simulator ini alat lokal satu orang, jadi beberapa bagian blueprint sengaja tidak dipasang.

| Bagian blueprint | Di sini | Alasan |
| :-- | :-- | :-- |
| Login, RBAC, sesi | Tidak ada; hanya bisa dibuka dari `127.0.0.1` | Dipakai satu orang di komputernya sendiri. Wajib ditambah sebelum dibagikan lewat jaringan. |
| Database dan Prisma | Tidak ada | Simulator hanya memakai isian form dan data staging. Sambungan ke database SIMRS dihapus 27 Desember 2026. |
| Konfigurasi di `.env` atau database | Layar Pengaturan, disimpan di `storage/settings.json` (mode 600, tidak dienkripsi) | Pengguna mengubahnya tanpa membuka berkas. `.env` hanya nilai awal. |
| Riwayat di MySQL | SQLite bawaan Node | Tanpa server tambahan. Isi form disimpan setelah identitasnya diganti data uji. |
| Awalan id elemen dari route | Tidak ada; isian memakai `f_`, tabel `g_` | Hanya ada satu halaman, jadi id tidak bisa bertabrakan. |
| Folder view per modul, halaman dimuat ke tab | Satu view, JavaScript di `public/` | Semua tab memakai form yang sama. |
| Log ke berkas | Konsol saja | Mengurangi jejak data pasien di disk. |
| Produksi SATUSEHAT | Hanya baca (Get) | `createSatuSehatTargets()` tidak pernah membuat client yang bisa menulis untuk produksi, jadi Kirim tidak bisa salah tujuan. |

Pengaman yang tidak boleh dilonggarkan: `APP_HOST` hanya loopback, pemeriksaan header `Host`, identitas uji saat Kirim, Kirim hanya ke staging,
dan rahasia Pengaturan yang tidak pernah dikirim ke layar.
