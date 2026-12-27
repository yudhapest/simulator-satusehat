import path from "node:path";
import { fileURLToPath } from "node:url";
import fastifyStatic from "@fastify/static";
import { Edge } from "edge.js";
import type { FastifyReply } from "fastify";
import fp from "fastify-plugin";
import { isProduction } from "../config/env";

const here = path.dirname(fileURLToPath(import.meta.url));

declare module "fastify" {
  interface FastifyReply {
    view(template: string, data?: Record<string, unknown>): Promise<FastifyReply>;
  }
}

export default fp(
  async (fastify) => {
    const edge = new Edge({ cache: isProduction });
    edge.mount(path.join(here, "../views"));

    fastify.decorateReply(
      "view",
      async function (this: FastifyReply, template: string, data: Record<string, unknown> = {}) {
        return this.type("text/html; charset=utf-8").send(await edge.render(template, data));
      }
    );

    await fastify.register(fastifyStatic, {
      root: path.join(here, "../../public"),
      prefix: "/public/",
    });
  },
  { name: "view" }
);
