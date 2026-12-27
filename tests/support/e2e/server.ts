/** Server untuk Playwright: buildApp yang sama dengan staging dan WHO tiruan. */
import { buildApp } from "../../../src/app";
import { env } from "../../../src/config/env";
import { createFakeIcd } from "../fakes/fakeIcd";
import { createFakeStaging } from "../fakes/fakeStaging";

const app = await buildApp({
  logger: false,
  staging: createFakeStaging().target,
  icd: createFakeIcd().icd,
});
await app.listen({ port: env.APP_PORT, host: env.APP_HOST });
