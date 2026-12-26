import { requireMe, userDb } from "@/lib/db";
import { HttpError, json, route, uuid } from "@/lib/http";
import { defaultModel, resolveModel } from "@/lib/ai/registry";
const COLS = "id,project_id,kind,title,model,params,pinned,archived,created_at,updated_at";
export const GET = route(async (req) => {
  await requireMe(); const q = new URL(req.url).searchParams, db = await userDb(), s = (q.get("q") ?? "").trim().slice(0, 80);
  let l = db.from("nx_conversations").select(COLS).eq("archived", q.get("archived") === "1").order("pinned", { ascending: false }).order("updated_at", { ascending: false }).limit(100);
  l = q.get("project") ? l.eq("project_id", uuid(q.get("project"))) : l.eq("kind", "chat");
  if (s) { const { data } = await db.rpc("nx_search", { q: s }); l = l.in("id", ((data ?? []) as { id: string }[]).map((x) => x.id)); }
  const { data, error } = await l; if (error) throw new HttpError(500, "schema");
  return { conversations: data };
});
export const POST = route(async (req) => {
  const me = await requireMe(["new", 60, 60]), b = await json(req), agent = b.kind === "agent";
  const model = typeof b.model === "string" && b.model ? (await resolveModel(me.id, b.model)).id : await defaultModel(me.id, me.prefs.model);
  const { data, error } = await (await userDb()).from("nx_conversations").insert({ user_id: me.id, kind: agent ? "agent" : "chat", project_id: agent ? uuid(b.projectId) : null, model, params: me.prefs.params ?? {} }).select(COLS).single();
  if (error) throw new HttpError(400, "save", error.message);
  return { conversation: data };
});
