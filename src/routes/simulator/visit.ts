import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import createError from "http-errors";
import {
  nextNumberResponse,
  savedVisitResponse,
  simulationResponse,
  stagingVisitResponse,
  visitFormSchema,
  visitLabels,
  visitListQuerySchema,
  visitListResponse,
  visitParamsSchema,
} from "../../requests/simulator/visitRequest";

const routes: FastifyPluginAsyncZod = async (fastify) => {
  fastify.get(
    "/visit/datagrid",
    {
      schema: {
        querystring: visitListQuerySchema,
        response: { 200: visitListResponse },
        labels: visitLabels,
      },
    },
    async ({ query }) => {
      const rows = fastify.simulation.listStagingVisits(query);
      return { total: rows.length, rows };
    }
  );

  fastify.get(
    "/visit/nextNumber",
    { schema: { response: { 200: nextNumberResponse } } },
    async () => ({
      registrationNumber: fastify.simulation.getNextRegistrationNumber(),
    })
  );

  fastify.get(
    "/visit/:registrationNumber",
    {
      schema: {
        params: visitParamsSchema,
        response: { 200: savedVisitResponse },
        labels: visitLabels,
      },
    },
    async (req) => {
      const saved = fastify.simulation.getSavedForm(req.params.registrationNumber);
      if (!saved) throw createError.NotFound("Kunjungan ini belum pernah dikirim ke staging.");
      return { ...saved, steps: fastify.simulation.listExchanges(req.params.registrationNumber) };
    }
  );

  const stagingSchema = {
    params: visitParamsSchema,
    response: { 200: stagingVisitResponse },
    labels: visitLabels,
  };
  fastify.get(
    "/visit/:registrationNumber/staging",
    { schema: stagingSchema },
    async ({ params }) => ({ visit: fastify.simulation.getStagingVisit(params.registrationNumber) })
  );
  fastify.delete(
    "/visit/:registrationNumber/staging",
    { schema: stagingSchema },
    async ({ params }) => {
      fastify.simulation.deleteVisit(params.registrationNumber);
      return { visit: null };
    }
  );

  const simulationSchema = {
    body: visitFormSchema,
    response: { 200: simulationResponse },
    labels: visitLabels,
  };
  fastify.post("/visit/check", { schema: simulationSchema }, (req) =>
    fastify.simulation.check(req.body)
  );
  fastify.post("/visit/send", { schema: simulationSchema }, (req) =>
    fastify.simulation.send(req.body)
  );
};

export default routes;
