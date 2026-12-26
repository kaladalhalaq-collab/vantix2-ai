import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cache } from "react";
import { env, missing } from "./env";
import { HttpError } from "./http";
import { job } from "./job";

/** The signed-in user's client: every query goes through Row Level Security. */
export const userDb = cache(async (): Promise<SupabaseClient> => {
  if (job.getStore()) return adminDb();
  const jar = await cookies();
  return createServerClient(env.supabaseUrl, env.supabaseAnon, {
    cookies: { getAll: () => jar.getAll(), setAll: (all) => { try { all.forEach(({ name, value, options }) => jar.set(name, value, options)); } catch { /* server component: the proxy refreshes the session */ } } },
  });
});
let svc: SupabaseClient | null = null;
/** Server key: usage, audit, encrypted connections and administration only. */
export const adminDb = () => (svc ??= createClient(env.supabaseUrl, env.supabaseService, { auth: { persistSession: false, autoRefreshToken: false } }));

export type Me = { id: string; email: string; name: string; role: "owner" | "admin" | "member"; status: "active" | "pending" | "blocked"; daily_tokens: number | null; can_run: boolean; prefs: Record<string, unknown> };
export type SysSettings = { signup?: "open" | "approval" | "closed"; dailyTokens?: number; cap?: number; defaultModel?: string; models?: string[] };

export const sysSettings = cache(async (): Promise<SysSettings> => ((await adminDb().from("nx_settings").select("data").eq("id", 1).maybeSingle()).data?.data ?? {}) as SysSettings);

/** Who is asking. Creates the profile on the first visit; OWNER_EMAIL (confirmed) becomes the owner. */
export const getMe = cache(async (): Promise<Me | null> => {
  if (missing().length) return null;
  const { data } = await (await userDb()).auth.getUser();
  const u = data.user;
  if (!u?.email) return null;
  const cols = "id,email,name,role,status,daily_tokens,can_run,prefs";
  const have = (await adminDb().from("nx_profiles").select(cols).eq("id", u.id).maybeSingle());
  if (have.error) throw new HttpError(500, "schema");
  const owner = !!u.email_confirmed_at && u.email.toLowerCase() === env.ownerEmail;
  if (have.data) {
    if (owner && have.data.role !== "owner") { await adminDb().from("nx_profiles").update({ role: "owner", status: "active", can_run: true }).eq("id", u.id); return { ...have.data, role: "owner", status: "active", can_run: true } as Me; }
    return have.data as Me;
  }
  const s = await sysSettings();
  const row = { id: u.id, email: u.email, name: String(u.user_metadata?.name ?? u.email.split("@")[0]).slice(0, 60), role: owner ? "owner" : "member", status: owner || s.signup === "open" ? "active" : s.signup === "closed" ? "blocked" : "pending", can_run: owner };
  const { data: made } = await adminDb().from("nx_profiles").upsert(row, { onConflict: "id", ignoreDuplicates: true }).select(cols).maybeSingle();
  return (made ?? (await adminDb().from("nx_profiles").select(cols).eq("id", u.id).single()).data) as Me;
});

/** The member a background job works for; only if still active. */
export async function memberById(id: string): Promise<Me | null> { const { data } = await adminDb().from("nx_profiles").select("id,email,name,role,status,daily_tokens,can_run,prefs").eq("id", id).maybeSingle(); return data?.status === "active" ? data as Me : null; }
/** For API routes: an active member, inside the rate limit. */
export async function requireMe(rate?: [key: string, limit: number, seconds: number]): Promise<Me> {
  if (missing().length) throw new HttpError(503, "setup");
  const me = await getMe();
  if (!me) throw new HttpError(401, "signin");
  if (me.status !== "active") throw new HttpError(403, me.status);
  if (rate) {
    const { data, error } = await adminDb().rpc("nx_hit", { p_user: me.id, p_key: rate[0], p_limit: rate[1], p_window: rate[2] });
    if (error) throw new HttpError(500, "schema");
    if (data === false) throw new HttpError(429, "rate");
  }
  return me;
}
export async function requireAdmin() { const me = await requireMe(); if (me.role === "member") throw new HttpError(403, "admin"); return me; }

export async function audit(user: string, action: string, detail: Record<string, unknown> = {}, project?: string | null) {
  await adminDb().from("nx_audit").insert({ user_id: user, project_id: project ?? null, action, detail });
}
