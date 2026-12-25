import "server-only";
import { adminDb, sysSettings, type Me } from "../db";
import { HttpError } from "../http";
import type { Usage } from "./types";
export async function allowance(me: Me) {
  const { data, error } = await adminDb().rpc("nx_used_today", { p_user: me.id });
  if (error) throw new HttpError(500, "schema");
  const limit = me.role === "owner" && me.daily_tokens === null ? null : me.daily_tokens ?? (await sysSettings()).dailyTokens ?? 200_000;
  return { used: Number(data ?? 0), limit };
}
export async function checkAllowance(me: Me) { const a = await allowance(me); if (a.limit !== null && a.used >= a.limit) throw new HttpError(429, "quota"); }
export async function track(me: Me, model: string, u: Usage, conversation: string | null, project: string | null) {
  if (!u.input && !u.output && !u.cacheRead && !u.cacheWrite) return;
  await adminDb().from("nx_usage").insert({ user_id: me.id, conversation_id: conversation, project_id: project, model, input: u.input, output: u.output, cache_read: u.cacheRead, cache_write: u.cacheWrite });
}
