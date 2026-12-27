import { tmpdir } from "node:os";

/** Lingkungan test ditulis di kode; .env tidak dibaca (lihat src/config/env.ts). */
Object.assign(process.env, {
  NODE_ENV: "test",
  APP_PORT: "3199",
  APP_HOST: "127.0.0.1",
  APP_TIMEZONE: "Asia/Jakarta",
  TZ: "Asia/Jakarta",
  HISTORY_FILE: ":memory:",
  // Sengaja tidak ada: pengaturan pengguna tidak boleh terbaca oleh test.
  SETTINGS_FILE: `${tmpdir()}/simulator-test-${process.pid}/settings.json`,
  SATUSEHAT_CLIENT_ID: "",
  SATUSEHAT_CLIENT_SECRET: "",
  SATUSEHAT_ORGANIZATION_ID: "",
  WHO_ICD_CLIENT_ID: "",
  WHO_ICD_CLIENT_SECRET: "",
});
