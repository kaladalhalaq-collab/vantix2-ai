import { requireMe, audit } from "@/lib/db";
import { env, sandboxReady } from "@/lib/env";
import { HttpError, json, route, str } from "@/lib/http";
import { listConnections, removeConnection, saveConnection } from "@/lib/connections";
import * as github from "@/lib/github";
import * as vercel from "@/lib/vercel";
import { listModels } from "@/lib/ai/registry";
export const GET = route(async () => {
  const me = await requireMe();
  const ai = await listModels(null).then((m) => ({ ok: true, models: m.length, error: undefined as string | undefined }), (e) => ({ ok: false, models: 0, error: e instanceof HttpError ? e.code : "ai_down" }));
  return { connections: await listConnections(me.id), ai, sandbox: sandboxReady(), canRun: me.can_run || me.role !== "member", oauth: !!(env.githubId && env.githubSecret) };
});
/** Checks the token against the service before saving it (encrypted). It is never sent back. */
export const POST = route(async (req) => {
  const me = await requireMe(["connect", 10, 300]), b = await json(req), token = str(b.token, 400).trim(); if (token.length < 20 || /\s/.test(token)) throw new HttpError(400, "token");
  if (b.provider === "github") { const u = await github.user(token).catch((e) => { throw e instanceof HttpError && e.code === "connect_github" ? new HttpError(400, "token") : e; }); await saveConnection(me.id, "github", { token }, { login: u.login, name: u.name ?? u.login, avatar: u.avatar_url, via: "token" }); }
  else if (b.provider === "vercel") { const u = await vercel.user(token).catch((e) => { throw e instanceof HttpError && e.code === "connect_vercel" ? new HttpError(400, "token") : e; }); await saveConnection(me.id, "vercel", { token }, { login: u.username, name: u.name ?? u.username, via: "token" }); }
  else throw new HttpError(400, "action");
  await audit(me.id, "connect", { provider: b.provider });
});
export const DELETE = route(async (req) => { const me = await requireMe(), p = new URL(req.url).searchParams.get("provider"); if (p !== "github" && p !== "vercel") throw new HttpError(400, "action"); await removeConnection(me.id, p); await audit(me.id, "disconnect", { provider: p }); });
