import { requireAdmin, adminDb, sysSettings, audit } from "@/lib/db";
import { DEFAULT_CAP } from "@/lib/ai/pricing";
import { HttpError, json, route, uuid } from "@/lib/http";
export const GET = route(async () => {
  await requireAdmin(); const db = adminDb(), day = new Date(); day.setUTCHours(0, 0, 0, 0);
  const [u, t, days, errs, log, set] = await Promise.all([db.from("nx_profiles").select("id,email,name,role,status,daily_tokens,can_run,created_at").order("created_at").limit(500), db.from("nx_usage").select("user_id,input,output,cache_write").gte("at", day.toISOString()).limit(5000), db.rpc("nx_usage_days", { p_user: null, p_days: 14 }), db.from("nx_audit").select("id,user_id,detail,at").eq("action", "error").order("at", { ascending: false }).limit(30), db.from("nx_audit").select("id,user_id,action,detail,at").neq("action", "error").order("at", { ascending: false }).limit(40), sysSettings()]);
  const today: Record<string, number> = {}; (t.data ?? []).forEach((r) => { today[r.user_id] = (today[r.user_id] ?? 0) + r.input + r.output + r.cache_write; });
  return { users: u.data ?? [], today, days: days.data ?? [], errors: errs.data ?? [], log: log.data ?? [], settings: set };
});
export const PATCH = route(async (req) => {
  const me = await requireAdmin(), b = await json(req), db = adminDb();
  if (b.settings && typeof b.settings === "object") {
    const s = b.settings as Record<string, unknown>;
    const data = { signup: ["open", "approval", "closed"].includes(String(s.signup)) ? s.signup : "approval", dailyTokens: Math.max(0, Math.round(Number(s.dailyTokens) || 0)) || 200_000, cap: Number.isFinite(Number(s.cap ?? NaN)) ? Math.min(100, Math.max(0, Math.round(Number(s.cap) * 100) / 100)) : DEFAULT_CAP, ...(typeof s.defaultModel === "string" && s.defaultModel ? { defaultModel: s.defaultModel.slice(0, 100) } : {}), models: Array.isArray(s.models) ? s.models.map(String).slice(0, 60) : [] };
    await db.from("nx_settings").update({ data, updated_at: new Date().toISOString() }).eq("id", 1); await audit(me.id, "admin.settings", data); return;
  }
  const id = uuid(b.user), { data: u } = await db.from("nx_profiles").select("id,role,email").eq("id", id).maybeSingle();
  if (!u) throw new HttpError(404, "user"); if (u.role === "owner" || u.id === me.id) throw new HttpError(403, "owner");
  if (u.role === "admin" && me.role !== "owner") throw new HttpError(403, "owner");
  const set: Record<string, unknown> = {};
  if (["active", "pending", "blocked"].includes(String(b.status))) set.status = b.status;
  if (["admin", "member"].includes(String(b.role)) && me.role === "owner") set.role = b.role;
  if (typeof b.can_run === "boolean") set.can_run = b.can_run;
  if (b.daily_tokens === null || Number(b.daily_tokens) >= 0) if (b.daily_tokens !== undefined) set.daily_tokens = b.daily_tokens === null ? null : Math.round(Number(b.daily_tokens));
  await db.from("nx_profiles").update(set).eq("id", id); await audit(me.id, "admin.user", { user: u.email, ...set });
});
