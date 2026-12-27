import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import {
  icdEntryResponse,
  icdLabels,
  icdParamsSchema,
  icdTreeQuerySchema,
  icdTreeResponse,
} from "../../requests/simulator/icdRequest";

const routes: FastifyPluginAsyncZod = async (fastify) => {
  fastify.get(
    "/icd/tree",
    {
      schema: {
        querystring: icdTreeQuerySchema,
        response: { 200: icdTreeResponse },
        labels: icdLabels,
      },
    },
    (req) => fastify.icd.listChildren(req.query.id)
  );

  fastify.get(
    "/icd/code/:code",
    { schema: { params: icdParamsSchema, response: { 200: icdEntryResponse }, labels: icdLabels } },
    (req) => fastify.icd.find(req.params.code)
  );
};

export default routes;
