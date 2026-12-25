import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

const keyOf = (secret: string) => {
  if (secret.length < 32) throw new Error("NEXUS_SECRET must be at least 32 characters");
  return Buffer.from(hkdfSync("sha256", secret, "nexus-ai", "connections-v1", 32));
};
/** AES-256-GCM. `bound` (user + provider) is authenticated, so a row copied to another user cannot be decrypted. */
export function seal(plain: string, bound: string, secret: string) {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", keyOf(secret), iv);
  c.setAAD(Buffer.from(bound));
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `v1.${Buffer.concat([iv, c.getAuthTag(), body]).toString("base64url")}`;
}
export function open(sealed: string, bound: string, secret: string) {
  if (!sealed.startsWith("v1.")) throw new Error("unknown format");
  const b = Buffer.from(sealed.slice(3), "base64url"), d = createDecipheriv("aes-256-gcm", keyOf(secret), b.subarray(0, 12));
  d.setAAD(Buffer.from(bound));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
}
