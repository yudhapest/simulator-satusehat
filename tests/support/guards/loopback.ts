/** Alamat yang dianggap lokal oleh pengaman jaringan test. */
const LOOPBACK_V4 = /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/;

export function isLoopbackHost(host: string): boolean {
  const h = host
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, "");

  return h === "localhost" || h === "::1" || LOOPBACK_V4.test(h) || /^::ffff:127\./.test(h);
}
