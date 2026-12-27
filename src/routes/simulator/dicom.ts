import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import {
  accessionSchema,
  dicomLabels,
  dicomMessageResponse,
  imagingOrdersResponse,
  imagingStudyResponse,
  radiologyReportSchema,
} from "../../requests/simulator/dicomRequest";
import { simulationResponse } from "../../requests/simulator/visitRequest";

const routes: FastifyPluginAsyncZod = async (fastify) => {
  fastify.get("/dicom/orders", { schema: { response: { 200: imagingOrdersResponse } } }, async () =>
    fastify.radiologyTest.listOrders()
  );

  fastify.post("/dicom/echo", { schema: { response: { 200: dicomMessageResponse } } }, () =>
    fastify.radiologyTest.echo()
  );

  fastify.post(
    "/dicom/store",
    {
      schema: {
        body: accessionSchema,
        response: { 200: dicomMessageResponse },
        labels: dicomLabels,
      },
    },
    (req) => fastify.radiologyTest.storeImage(req.body.accession)
  );

  fastify.get(
    "/dicom/study",
    {
      schema: {
        querystring: accessionSchema,
        response: { 200: imagingStudyResponse },
        labels: dicomLabels,
      },
    },
    (req) => fastify.radiologyTest.findStudy(req.query.accession)
  );

  fastify.post(
    "/dicom/report",
    {
      schema: {
        body: radiologyReportSchema,
        response: { 200: simulationResponse },
        labels: dicomLabels,
      },
    },
    (req) => fastify.radiologyTest.sendReport(req.body)
  );
};

export default routes;
