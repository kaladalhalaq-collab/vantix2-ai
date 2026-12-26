import "server-only";
import { generateVAPIDKeys, sendNotification } from "web-push";
import { adminDb } from "./db";
import { env } from "./env";
import { HttpError } from "./http";
import { open, seal } from "./crypto";
const BOUND = "push:vapid";
/** The signing pair, made on first use and kept in the database, so nobody has to add a variable for it. */
async function pair(): Promise<{ pub: string; priv: string }> {
  const read = async () => { const { data, error } = await adminDb().from("nx_push_key").select("pub,secret").eq("id", 1).maybeSingle(); if (error) throw new HttpError(500, "schema3"); return data; };
  let row = await read();
  if (!row) { const k = generateVAPIDKeys(); await adminDb().from("nx_push_key").upsert({ id: 1, pub: k.publicKey, secret: seal(k.privateKey, BOUND, env.secret) }, { onConflict: "id", ignoreDuplicates: true }); row = await read(); }
  if (!row) throw new HttpError(500, "schema3");
  return { pub: row.pub, priv: open(row.secret, BOUND, env.secret) };
}
export const publicKey = async () => (await pair()).pub;
/** Only the browsers' own push services: a member can't point the server at any other address. */
const HOSTS = /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9.-]+\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)$/;
export async function subscribe(user: string, s: unknown, lang: string) {
  const x = s as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } }; let u: URL; try { u = new URL(String(x?.endpoint)); } catch { throw new HttpError(400, "push_bad"); }
  if (u.protocol !== "https:" || !HOSTS.test(u.hostname) || u.href.length > 1000 || typeof x.keys?.p256dh !== "string" || typeof x.keys.auth !== "string") throw new HttpError(400, "push_bad");
  const { error } = await adminDb().from("nx_push").upsert({ user_id: user, endpoint: u.href, keys: { p256dh: x.keys.p256dh.slice(0, 200), auth: x.keys.auth.slice(0, 100) }, lang: lang === "en" ? "en" : "ar" }, { onConflict: "endpoint" });
  if (error) throw new HttpError(500, "schema3");
}
export async function unsubscribe(user: string, endpoint: string) { await adminDb().from("nx_push").delete().eq("user_id", user).eq("endpoint", endpoint); }
export type Note = { title: [string, string]; body: string | [string, string]; url: string; tag: string };
/** Tells every device of this member. A device that is gone is forgotten; nothing here ever fails the work itself. */
export async function notify(user: string, n: Note, origin: string) {
  try {
    const { data } = await adminDb().from("nx_push").select("id,endpoint,keys,lang").eq("user_id", user).limit(10); if (!data?.length) return;
    const k = await pair();
    await Promise.all(data.map(async (d) => {
      const i = d.lang === "en" ? 1 : 0, payload = JSON.stringify({ title: n.title[i], body: (typeof n.body === "string" ? n.body : n.body[i]).slice(0, 180), url: n.url, tag: n.tag, lang: d.lang });
      try { await sendNotification({ endpoint: d.endpoint, keys: d.keys }, payload, { TTL: 86_400, urgency: "high", timeout: 8000, vapidDetails: { subject: origin.startsWith("https:") ? origin : "https://example.com", publicKey: k.pub, privateKey: k.priv } }); }
      catch (e) { const s = (e as { statusCode?: number }).statusCode; if (s === 404 || s === 410) await adminDb().from("nx_push").delete().eq("id", d.id); else console.error("[app] push", s ?? (e instanceof Error ? e.message : "")); }
    }));
  } catch (e) { console.error("[app] push", e instanceof Error ? e.message : e); }
}
