import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import {
  settingsBodySchema,
  settingsLabels,
  settingsSavedResponse,
  settingsTestResponse,
  settingsTestSchema,
  settingsViewResponse,
} from "../../requests/simulator/settingsRequest";
import { testConnection } from "../../services/simulator/settings/connectionTests";

const routes: FastifyPluginAsyncZod = async (fastify) => {
  fastify.get("/settings", { schema: { response: { 200: settingsViewResponse } } }, async () =>
    fastify.settings.getView()
  );

  fastify.put(
    "/settings",
    {
      schema: {
        body: settingsBodySchema,
        response: { 200: settingsSavedResponse },
        labels: settingsLabels,
      },
      // Dirakit ulang sesudah jawabannya terkirim.
      onResponse: async (_req, reply) => {
        if (reply.statusCode === 200) fastify.restart();
      },
    },
    async (req) => {
      fastify.settings.save(req.body);
      return { message: "Pengaturan tersimpan." };
    }
  );

  fastify.post(
    "/settings/test",
    {
      schema: {
        body: settingsTestSchema,
        response: { 200: settingsTestResponse },
        labels: settingsLabels,
      },
    },
    (req) => testConnection(req.body.target, fastify.settings.merge(req.body.settings))
  );
};

export default routes;
