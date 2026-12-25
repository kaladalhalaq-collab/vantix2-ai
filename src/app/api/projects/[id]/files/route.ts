import { requireMe, audit } from "@/lib/db";
import { HttpError, json, route } from "@/lib/http";
import { cleanPath } from "@/lib/policy";
import { openWorkspace } from "@/lib/workspace";
type P = { id: string };
export const maxDuration = 60;
const path = (v: unknown) => { const p = cleanPath(v); if (!p) throw new HttpError(400, "path"); return p; };
export const GET = route<P>(async (req, { id }) => {
  const me = await requireMe(), q = new URL(req.url).searchParams, w = await openWorkspace(me, id);
  if (q.has("path")) { const p = path(q.get("path")), f = w.read(p); if (!f && w.original(p) === null) throw new HttpError(404, "file"); return { path: p, text: f?.text ?? null, binary: f?.binary ?? false, deleted: !f, original: w.original(p) }; }
  if (q.has("q")) { const s = (q.get("q") ?? "").trim(); return s.length < 2 ? { names: [], hits: [] } : w.search(s.slice(0, 200)); }
  if (q.has("changes")) return { changes: w.changes().map((c) => ({ path: c.path, op: c.op, by: c.by, at: c.updated_at, isNew: w.original(c.path) === null && !w.originalBytes(c.path), before: w.original(c.path), after: c.content })) };
  return { files: w.files(true) };
});
export const PUT = route<P>(async (req, { id }) => { const me = await requireMe(), b = await json(req), p = path(b.path); if (typeof b.text !== "string") throw new HttpError(400, "json"); const w = await openWorkspace(me, id); if (b.create && w.has(p)) throw new HttpError(409, "exists"); await w.write(p, b.text, "user"); });
export const POST = route<P>(async (req, { id }) => { const me = await requireMe(), b = await json(req), w = await openWorkspace(me, id); if (b.action === "rename") return void (await w.rename(path(b.from), path(b.to), "user")); if (b.action === "discard") return void (await w.discard(b.paths === null ? null : (Array.isArray(b.paths) ? b.paths : []).map(path))); throw new HttpError(400, "action"); });
export const DELETE = route<P>(async (req, { id }) => { const me = await requireMe(), p = path(new URL(req.url).searchParams.get("path")), w = await openWorkspace(me, id); await w.remove(p, "user"); await audit(me.id, "file.delete", { path: p, by: "user" }, id); });
