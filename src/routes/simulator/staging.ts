import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { kfaDetailResponse, kfaLabels, kfaParamsSchema } from "../../requests/simulator/kfaRequest";
import {
  stagingLabels,
  stagingListQuerySchema,
  stagingListResponse,
  stagingPullSchema,
  stagingStateResponse,
  stagingSummaryResponse,
} from "../../requests/simulator/stagingRequest";

const routes: FastifyPluginAsyncZod = async (fastify) => {
  fastify.get(
    "/staging/summary",
    { schema: { response: { 200: stagingSummaryResponse } } },
    async () => fastify.stagingDirectory.getSummary()
  );

  fastify.post(
    "/staging/pull",
    {
      schema: {
        body: stagingPullSchema,
        response: { 200: stagingStateResponse },
        labels: stagingLabels,
      },
    },
    (req) => fastify.stagingDirectory.pull(req.body.resource)
  );

  fastify.get(
    "/staging/datagrid",
    {
      schema: {
        querystring: stagingListQuerySchema,
        response: { 200: stagingListResponse },
        labels: stagingLabels,
      },
    },
    async (req) => fastify.stagingDirectory.list(req.query)
  );

  fastify.get(
    "/staging/product/:code",
    {
      schema: { params: kfaParamsSchema, response: { 200: kfaDetailResponse }, labels: kfaLabels },
    },
    (req) => fastify.stagingDirectory.getProduct(req.params.code)
  );
};

export default routes;
