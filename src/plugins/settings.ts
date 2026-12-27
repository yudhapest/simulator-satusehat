import fp from "fastify-plugin";
import { env } from "../config/env";
import { SettingsStore } from "../services/simulator/settings/settingsStore";

declare module "fastify" {
  interface FastifyInstance {
    settings: SettingsStore;
    /** Merakit ulang aplikasi dengan pengaturan baru; diisi server.ts. */
    restart: () => void;
  }
}

export default fp<{ restart?: () => void }>(
  async (fastify, options) => {
    fastify.decorate("settings", new SettingsStore(env.SETTINGS_FILE, env));
    fastify.decorate("restart", options.restart ?? (() => {}));
  },
  { name: "settings" }
);
