/**
 * Pengaman 2: koneksi TCP ke host selain loopback dilempar error.
 *
 * Dipasang lewat `--import` sebelum kode lain, jadi berlaku untuk semua klien
 * (fetch/undici, soket DICOM) karena semuanya akhirnya
 * memanggil `net.Socket.prototype.connect`. Pemeriksaan memakai host yang diminta,
 * sebelum DNS dan sebelum paket keluar dari mesin.
 */
import net from "node:net";
import { isLoopbackHost } from "./loopback";

export { isLoopbackHost };

function requestedHost(args: unknown[]): string | undefined {
  // Node memanggil connect() dengan hasil normalizeArgs: satu array [options, callback].
  const [first, second] = Array.isArray(args[0]) ? (args[0] as unknown[]) : args;

  // connect(path) untuk socket unix: bukan jaringan.
  if (first && typeof first === "object") {
    const o = first as { path?: string; host?: string };

    if (o.path) return undefined;

    return o.host ?? "localhost";
  }

  if (typeof first === "string") return undefined; // path

  // connect(port, host?)
  return typeof second === "string" ? second : "localhost";
}

const original = net.Socket.prototype.connect;

net.Socket.prototype.connect = function (this: net.Socket, ...args: unknown[]) {
  const host = requestedHost(args);

  if (host !== undefined && !isLoopbackHost(host)) {
    const error = new Error(
      `networkGuard: koneksi ke "${host}" diblokir saat test (hanya loopback)`
    );

    // Error dikirim lewat event 'error' seperti kegagalan koneksi biasa.
    process.nextTick(() => this.destroy(error));

    return this;
  }

  return (original as (...a: unknown[]) => net.Socket).apply(this, args);
} as typeof net.Socket.prototype.connect;
