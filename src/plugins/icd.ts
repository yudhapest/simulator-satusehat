import fp from "fastify-plugin";
import { IcdService } from "../services/simulator/icd/icdService";

declare module "fastify" {
  interface FastifyInstance {
    icd: IcdService;
  }
}

export default fp<{ icd?: IcdService }>(
  async (fastify, options) => {
    const { clientId, clientSecret } = fastify.settings.current.icd;
    const credentials = clientId && clientSecret ? { clientId, clientSecret } : null;
    fastify.decorate("icd", options.icd ?? new IcdService(credentials));
  },
  { name: "icd", dependencies: ["settings"] }
);
