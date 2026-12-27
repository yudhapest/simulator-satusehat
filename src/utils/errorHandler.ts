import type { FastifyReply, FastifyRequest } from "fastify";
import { hasZodFastifySchemaValidationErrors } from "fastify-type-provider-zod";

type AppError = Error & { statusCode?: number };

/** Error handler global. Bentuk jawaban selalu `{ status: "error", message }`. */
export function appErrorHandler(error: AppError, request: FastifyRequest, reply: FastifyReply) {
  if (hasZodFastifySchemaValidationErrors(error)) {
    const schema = request.routeOptions.schema as { labels?: Record<string, string> } | undefined;
    const errors = error.validation.map((issue) => {
      const field = issue.instancePath.replace(/^\//, "").replaceAll("/", ".");
      const parts = field.split(".");
      const labels = schema?.labels ?? {};
      const label = labels[parts[0] ?? ""] ?? labels[parts.at(-1) ?? ""] ?? field;
      return { field, message: `${label || "Data"}: ${issue.message}` };
    });
    return reply.code(400).send({
      status: "error",
      message: `Periksa kembali isian Anda. ${errors.map((entry) => entry.message).join(", ")}`,
      errors,
    });
  }

  const statusCode = error.statusCode ?? 500;
  if (statusCode < 500) {
    request.log.warn({ message: error.message }, "[App] permintaan ditolak");
    return reply.code(statusCode).send({ status: "error", message: error.message });
  }

  request.log.error(error);
  // Teks asli error program bersifat teknis: cukup di log, dicari lewat kodenya.
  return reply.code(statusCode).send({
    status: "error",
    message: `Terjadi kesalahan di aplikasi. Lihat log dengan kode ${request.id}.`,
  });
}
