import { requireMe, adminDb, userDb } from "@/lib/db";
import { json, route, str } from "@/lib/http";
import { allowance } from "@/lib/ai/usage";
export const GET = route(async () => {
  const me = await requireMe(), [today, days] = await Promise.all([allowance(me), adminDb().rpc("nx_usage_days", { p_user: me.id, p_days: 30 })]);
  return { me: { email: me.email, name: me.name, role: me.role, can_run: me.can_run, prefs: me.prefs }, today, days: days.data ?? [] };
});
export const PATCH = route(async (req) => {
  const me = await requireMe(), b = await json(req), set: Record<string, unknown> = {};
  if (typeof b.name === "string" && b.name.trim()) set.name = str(b.name, 60).trim();
  if (b.params && typeof b.params === "object") { const p = b.params as Record<string, unknown>; set.prefs = { ...me.prefs, params: { ...(typeof p.effort === "string" && ["low", "medium", "high", "xhigh", "max"].includes(p.effort) ? { effort: p.effort } : {}), ...(Number(p.maxTokens) ? { maxTokens: Math.min(128_000, Math.max(256, Math.round(Number(p.maxTokens)))) } : {}), ...(typeof p.system === "string" && p.system.trim() ? { system: p.system.slice(0, 4000) } : {}) } }; }
  if (typeof b.free === "boolean" && me.role === "owner") set.prefs = { ...(set.prefs as object ?? me.prefs), free: b.free };
  if (Object.keys(set).length) await adminDb().from("nx_profiles").update(set).eq("id", me.id);
});
/** Signs out every device, this one included. */
export const DELETE = route(async () => { await requireMe(); await (await userDb()).auth.signOut({ scope: "global" }); });
