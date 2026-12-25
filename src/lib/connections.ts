import "server-only";
import { adminDb } from "./db";
import { env } from "./env";
import { HttpError } from "./http";
import { open, seal } from "./crypto";
export type ProviderId = "github" | "vercel";
export type Secret = { token: string; refresh?: string; expires?: number };
export type Connection = { provider: ProviderId; meta: { login?: string; name?: string; avatar?: string; via?: "oauth" | "token" }; created_at: string };
export async function saveConnection(user: string, p: ProviderId, s: Secret, meta: Connection["meta"]) {
  const { error } = await adminDb().from("nx_connections").upsert({ user_id: user, provider: p, secret: seal(JSON.stringify(s), `${user}:${p}`, env.secret), meta });
  if (error) throw new HttpError(500, "schema");
}
export async function listConnections(user: string): Promise<Connection[]> { return ((await adminDb().from("nx_connections").select("provider,meta,created_at").eq("user_id", user)).data ?? []) as Connection[]; }
export async function removeConnection(user: string, p: ProviderId) { await adminDb().from("nx_connections").delete().eq("user_id", user).eq("provider", p); }
/** The decrypted token, for server-side calls only. */
export async function tokenOf(user: string, p: ProviderId): Promise<string> {
  const { data } = await adminDb().from("nx_connections").select("secret,meta").eq("user_id", user).eq("provider", p).maybeSingle();
  if (!data) throw new HttpError(409, `connect_${p}`);
  let s: Secret;
  try { s = JSON.parse(open(data.secret, `${user}:${p}`, env.secret)); } catch { throw new HttpError(409, `connect_${p}`); }
  if (p === "github" && s.expires && s.refresh && s.expires < Date.now() + 60_000) {
    const r = await fetch("https://github.com/login/oauth/access_token", { method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" }, body: JSON.stringify({ client_id: env.githubId, client_secret: env.githubSecret, grant_type: "refresh_token", refresh_token: s.refresh }) }).then((x) => x.json()).catch(() => null) as { access_token?: string; refresh_token?: string; expires_in?: number } | null;
    if (!r?.access_token) throw new HttpError(409, "connect_github");
    s = { token: r.access_token, refresh: r.refresh_token ?? s.refresh, expires: r.expires_in ? Date.now() + r.expires_in * 1000 : undefined };
    await saveConnection(user, p, s, data.meta);
  }
  return s.token;
}
