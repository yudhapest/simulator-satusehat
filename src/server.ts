import { buildApp } from "./app";
import { env } from "./config/env";

let app: Awaited<ReturnType<typeof buildApp>>;
let restarting = false;

async function launch() {
  app = await buildApp({ restart });
  await app.listen({ port: env.APP_PORT, host: env.APP_HOST });
}

/** Pengaturan baru dibaca dengan merakit ulang aplikasi; proses dan alamatnya tetap. */
function restart() {
  if (restarting) return;
  restarting = true;
  app
    .close()
    .then(launch)
    .catch(fail)
    .finally(() => (restarting = false));
}

function fail(error: unknown) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, async () => {
    await app.close();
    process.exit(0);
  });
}
launch().catch(fail);
