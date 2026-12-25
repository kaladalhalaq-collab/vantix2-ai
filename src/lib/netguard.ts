import { BlockList, isIP } from "node:net";
/** Addresses a member-supplied URL must never reach: loopback, private networks, cloud metadata, multicast and the like. */
const bad = new BlockList();
for (const [a, n] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3]] as const) bad.addSubnet(a, n, "ipv4");
for (const [a, n] of [["::", 96], ["64:ff9b::", 96], ["64:ff9b:1::", 48], ["100::", 64], ["2001::", 32], ["2001:db8::", 32], ["2002::", 16], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8]] as const) bad.addSubnet(a, n, "ipv6");
export function privateAddress(ip: string): boolean {
  const v = isIP(ip); if (!v) return true;
  if (v === 4) return bad.check(ip, "ipv4");
  const h = new URL(`http://[${ip.split("%")[0]}]`).hostname.slice(1, -1), m = /^::ffff:([0-9a-f]+):([0-9a-f]+)$/.exec(h);
  if (m) { const a = parseInt(m[1], 16), b = parseInt(m[2], 16); return bad.check(`${a >> 8}.${a & 255}.${b >> 8}.${b & 255}`, "ipv4"); }
  return bad.check(h, "ipv6");
}
/** An https address on the public internet, or null. Names are checked again when they are resolved. */
export function publicUrl(v: unknown, allowPrivate = false): URL | null {
  let u: URL; try { u = new URL(String(v).trim()); } catch { return null; }
  if (allowPrivate) return u;
  const h = u.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (u.protocol !== "https:" || u.username || u.password || u.href.length > 500) return null;
  if (isIP(h) ? privateAddress(h) : !h.includes(".") || /\.(local|internal|localhost|home|lan)$/i.test(h)) return null;
  return u;
}
