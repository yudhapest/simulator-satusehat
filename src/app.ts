import { randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import autoload from "@fastify/autoload";
import Fastify, { type FastifyInstance, type FastifyServerOptions } from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from "fastify-type-provider-zod";
import { z } from "zod";
import { id } from "zod/locales";
import { isProduction } from "./config/env";
import type { IcdService } from "./services/simulator/icd/icdService";
import type { StagingTarget } from "./services/simulator/shared/satuSehatTarget";
import { appErrorHandler } from "./utils/errorHandler";

const here = path.dirname(fileURLToPath(import.meta.url));

// Pesan validasi Zod berbahasa Indonesia.
z.config(id());

export interface BuildAppOptions {
  logger?: FastifyServerOptions["logger"];
  /** Mengganti tujuan Kirim (test: server tiruan; null: kredensial belum diisi). */
  staging?: StagingTarget | null;
  /** Mengganti sumber ICD-10 (test: WHO tiruan). */
  icd?: IcdService;
  /** Dipanggil sebelum route dimuat (test: mengumpulkan daftar route). */
  beforeRoutes?: (app: FastifyInstance) => void;
  /** Dipanggil setelah Pengaturan disimpan. */
  restart?: () => void;
}

function createLogger(): FastifyServerOptions["logger"] {
  return {
    level: "info",
    serializers: {
      // Query string bisa berisi nama pasien (kotak pencarian), jadi tidak dicatat.
      req: (req) => ({ method: req.method, url: req.url?.split("?")[0] }),
    },
    ...(isProduction
      ? {}
      : {
          transport: {
            target: "pino-pretty",
            options: { translateTime: "SYS:HH:MM:ss", ignore: "pid,hostname" },
          },
        }),
  };
}

/** Merakit aplikasi tanpa listen. Dipakai server.ts dan test, jadi susunannya selalu sama. */
export async function buildApp(options: BuildAppOptions = {}) {
  const app = Fastify({
    logger: options.logger ?? createLogger(),
    // Bawaannya 72 detik, dan app.close() ikut menunggu selama itu.
    keepAliveTimeout: 5_000,
    // Kode acak di pesan error, untuk dicari di log.
    genReqId: () => randomBytes(5).toString("hex"),
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.setErrorHandler(appErrorHandler);
  app.setNotFoundHandler((_req, reply) => {
    reply.code(404).send({ status: "error", message: "Alamat tidak ditemukan." });
  });

  try {
    await app.register(autoload, {
      dir: path.join(here, "plugins"),
      options: {
        staging: options.staging,
        icd: options.icd,
        restart: options.restart,
      },
    });
    options.beforeRoutes?.(app as unknown as FastifyInstance);
    // Nama folder menjadi awalan URL: routes/simulator/visit.ts -> /simulator/visit/...
    await app.register(autoload, { dir: path.join(here, "routes") });
    await app.ready();
  } catch (error) {
    await app.close().catch(() => {});
    throw error;
  }
  return app;
}
