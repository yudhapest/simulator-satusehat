import helmet from "@fastify/helmet";
import fp from "fastify-plugin";
import createError from "http-errors";

const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * 1. Header keamanan (helmet). Script tidak dibatasi karena EasyUI memakai inline script dan eval.
 * 2. Header Host harus alamat komputer ini. Tanpa ini situs lain bisa membaca data pasien lewat
 *    domain yang diarahkan ke 127.0.0.1 (DNS rebinding).
 * 3. Header Origin: POST dari halaman di luar aplikasi ditolak (CSRF).
 */
export default fp(
  async (fastify) => {
    await fastify.register(helmet, {
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: helmet.contentSecurityPolicy.dangerouslyDisableDefaultSrc,
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          frameAncestors: ["'none'"],
          formAction: ["'self'"],
          connectSrc: ["'self'"],
        },
      },
      strictTransportSecurity: false,
      crossOriginOpenerPolicy: false,
      originAgentCluster: false,
    });

    fastify.addHook("onRequest", async (req) => {
      if (!LOCAL_HOSTS.has(req.hostname)) {
        throw createError.Forbidden("Aplikasi ini hanya bisa dibuka dari komputer ini.");
      }
      const { origin } = req.headers;
      if (origin && UNSAFE_METHODS.has(req.method) && URL.parse(origin)?.host !== req.host) {
        throw createError.Forbidden("Permintaan ditolak: berasal dari halaman di luar aplikasi.");
      }
    });
  },
  { name: "security" }
);
