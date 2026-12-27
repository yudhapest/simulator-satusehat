import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";

const routes: FastifyPluginAsyncZod = async (fastify) => {
  /** Berganti setiap aplikasi dirakit ulang; dipakai layar Pengaturan untuk menunggu. */
  const startedAt = Date.now();

  fastify.get("/", async (_req, reply) =>
    reply.view("simulator/index", {
      icdReady: fastify.icd.ready,
      satusehat: fastify.satusehat,
    })
  );

  fastify.get("/health", async () => {
    const { ready, environment } = fastify.satusehat;
    return {
      status: "ok",
      startedAt,
      satusehat: ready ? environment : null,
    };
  });
};

export default routes;
