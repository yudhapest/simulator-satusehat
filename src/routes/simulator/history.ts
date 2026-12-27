import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import createError from "http-errors";
import {
  historyDetailResponse,
  historyListQuerySchema,
  historyListResponse,
  historyParamsSchema,
} from "../../requests/simulator/historyRequest";

const routes: FastifyPluginAsyncZod = async (fastify) => {
  fastify.get(
    "/history/datagrid",
    { schema: { querystring: historyListQuerySchema, response: { 200: historyListResponse } } },
    async (req) => fastify.history.list(req.query)
  );

  fastify.get(
    "/history/:id",
    { schema: { params: historyParamsSchema, response: { 200: historyDetailResponse } } },
    async (req) => {
      const entry = fastify.history.find(req.params.id);
      if (!entry) throw createError.NotFound("Riwayat tidak ditemukan.");
      return entry;
    }
  );
};

export default routes;
