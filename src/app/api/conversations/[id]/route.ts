import { requireMe, userDb, adminDb } from "@/lib/db";
import { HttpError, json, route, str, uuid } from "@/lib/http";
import { resolveModel } from "@/lib/ai/registry";
import type { Block, Effort } from "@/lib/ai/types";
import type { Message } from "@/lib/engine";
import { pathsOf } from "@/lib/files";
type P = { id: string };
export const GET = route<P>(async (_r, { id }) => {
  await requireMe(); const db = await userDb();
  const [{ data: c }, { data: m }] = await Promise.all([db.from("nx_conversations").select("id,project_id,kind,title,model,params,pinned,archived,updated_at,busy_until").eq("id", uuid(id)).maybeSingle(), db.from("nx_messages").select("id,seq,role,content,meta,created_at").eq("conversation_id", id).order("seq")]);
  if (!c) throw new HttpError(404, "conversation");
  return { conversation: { ...c, busy: !!c.busy_until && +new Date(c.busy_until) > Date.now() }, messages: m ?? [] };
});
export const PATCH = route<P>(async (req, { id }) => {
  const me = await requireMe(), b = await json(req), set: Record<string, unknown> = {};
  if (typeof b.title === "string") set.title = str(b.title, 160).trim();
  if (typeof b.pinned === "boolean") set.pinned = b.pinned;
  if (typeof b.archived === "boolean") set.archived = b.archived;
  if (typeof b.model === "string") { set.model = (await resolveModel(me.id, b.model)).id; await adminDb().from("nx_profiles").update({ prefs: { ...me.prefs, model: set.model } }).eq("id", me.id); }
  if (b.params && typeof b.params === "object") { const p = b.params as Record<string, unknown>; set.params = { ...(["low", "medium", "high", "xhigh", "max"].includes(String(p.effort)) ? { effort: p.effort as Effort } : {}), ...(Number(p.maxTokens) ? { maxTokens: Math.min(128_000, Math.max(256, Math.round(Number(p.maxTokens)))) } : {}), ...(typeof p.system === "string" && p.system.trim() ? { system: p.system.slice(0, 4000) } : {}) }; }
  const { data } = await (await userDb()).from("nx_conversations").update(set).eq("id", uuid(id)).select("id,title,model,params,pinned,archived").maybeSingle();
  if (!data) throw new HttpError(404, "conversation");
  return { conversation: data };
});
export const DELETE = route<P>(async (_r, { id }) => {
  await requireMe(); const db = await userDb();
  const { data: m } = await db.from("nx_messages").select("content,meta").eq("conversation_id", uuid(id));
  const files = (m ?? []).flatMap((x) => [...(x.content as Block[]).flatMap(pathsOf), ...Object.values((x.meta as Message["meta"]).tools ?? {}).flatMap((t) => [...(t.files ?? []).map((f) => f.path), ...(t.shown ?? []).flatMap(pathsOf)])]);
  for (let i = 0; i < files.length; i += 100) await db.storage.from("nx-files").remove(files.slice(i, i + 100));
  await db.from("nx_conversations").delete().eq("id", id);
});
