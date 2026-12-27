/**
 * Integrasi: semua route di src/routes
 * Cakupan: segmen path camelCase dan skema input serta jawaban di setiap route /simulator.
 * Di luar cakupan: isi jawabannya (test per route).
 */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { buildApp } from "../../../src/app";

type Route = { method: string; url: string; schema: Record<string, unknown> };
const routes: Route[] = [];
let app: Awaited<ReturnType<typeof buildApp>>;

before(async () => {
  app = await buildApp({
    logger: false,
    staging: null,
    beforeRoutes: (instance) =>
      instance.addHook("onRoute", ({ method, url, schema }) => {
        routes.push({ method: String(method), url, schema: { ...schema } });
      }),
  });
});
after(() => app.close());

const simulatorRoutes = () =>
  routes.filter(({ method, url }) => method !== "HEAD" && url.startsWith("/simulator/"));

describe("route aplikasi", () => {
  // Happy Path: standar route project (camelCase, tanpa tanda hubung).
  it("harus memakai segmen path camelCase", () => {
    assert.ok(simulatorRoutes().length > 15, `${routes.length} route terkumpul`);
    const wrong = simulatorRoutes().filter(({ url }) =>
      url
        .split("/")
        .filter((segment) => segment && !segment.startsWith(":"))
        .some((segment) => !/^[a-z][a-zA-Z0-9]*$/.test(segment))
    );
    assert.deepEqual(wrong, []);
  });

  // Security: field yang tidak ada di skema jawaban dibuang, jadi data lebih tidak ikut keluar.
  it("harus punya skema jawaban, dan skema input bila menerima parameter", () => {
    const wrong = simulatorRoutes().filter(
      ({ url, schema }) => !schema.response || (url.includes(":") && !schema.params)
    );
    assert.deepEqual(wrong, []);
  });
});
