import { cookies } from "next/headers";
import { requireMe, audit, adminDb } from "@/lib/db";
import { HttpError, json, route, str, uuid } from "@/lib/http";
import { mayAlways } from "@/lib/connector-policy";
import { connectorUrl, create, join, originOf, patch, rowOf, rows, type Row } from "@/lib/mcp";
export const maxDuration = 60;
const show = (r: Row) => ({ id: r.id, name: r.name, url: r.url, state: r.state, enabled: r.enabled, allowed: r.allowed, tools: r.tools.map((t) => ({ name: t.name, about: t.about.slice(0, 160), reads: t.reads, always: mayAlways(t) })) });
export const GET = route(async () => { const me = await requireMe(); return { connectors: (await rows(me.id)).map(show) }; });
async function begin(r: Row, req: Request) {
  const o = originOf(req), j = await join(r, o);
  if (j.authorize && j.state) (await cookies()).set("nx_mcp", j.state, { httpOnly: true, secure: o.startsWith("https:"), sameSite: "lax", maxAge: 900, path: "/api/connectors" });
  return { authorize: j.authorize, connector: show(r) };
}
export const POST = route(async (req) => {
  const me = await requireMe(["mcp", 20, 300]), b = await json(req);
  if (b.id) return begin(await rowOf(me.id, uuid(b.id)), req);
  const u = connectorUrl(b.url), name = str(b.name, 40).replace(/[\r\n,:]/g, " ").trim(), token = str(b.token, 2000).trim();
  if (!u) throw new HttpError(400, "mcp_url"); if (!name) throw new HttpError(400, "name"); if (/\s/.test(token)) throw new HttpError(400, "token");
  const r = await create(me, name, u.href.replace(/\/$/, u.pathname === "/" ? "" : "/"), token);
  try { const x = await begin(r, req); await audit(me.id, "connect", { provider: name }); return x; }
  catch (e) { await adminDb().from("nx_connectors").delete().eq("id", r.id); throw e; }
});
export const PATCH = route(async (req) => {
  const me = await requireMe(), b = await json(req), r = await rowOf(me.id, uuid(b.id)), set: Partial<Row> = {};
  if (typeof b.enabled === "boolean") set.enabled = b.enabled;
  if (Array.isArray(b.allowed)) set.allowed = r.tools.filter((t) => mayAlways(t) && (b.allowed as unknown[]).includes(t.name)).map((t) => t.name);
  if (Object.keys(set).length) await patch(r, set); return { connector: show(r) };
});
export const DELETE = route(async (req) => { const me = await requireMe(), r = await rowOf(me.id, uuid(new URL(req.url).searchParams.get("id"))); await adminDb().from("nx_connectors").delete().eq("id", r.id).eq("user_id", me.id); await audit(me.id, "disconnect", { provider: r.name }); });
