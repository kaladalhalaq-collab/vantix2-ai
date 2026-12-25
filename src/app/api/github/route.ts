import { cookies } from "next/headers";
import { randomBytes } from "node:crypto";
import { requireMe } from "@/lib/db";
import { env } from "@/lib/env";
import { HttpError, route } from "@/lib/http";
import { tokenOf } from "@/lib/connections";
import * as github from "@/lib/github";
/** ?connect starts OAuth; otherwise the repositories the token can see. */
export const GET = route(async (req) => {
  const me = await requireMe(), u = new URL(req.url);
  if (!u.searchParams.has("connect")) return { repos: (await github.repos(await tokenOf(me.id, "github"))).map((r) => ({ id: r.id, name: r.full_name, private: r.private, description: r.description, language: r.language, pushedAt: r.pushed_at, push: r.permissions?.push ?? false })) };
  if (!env.githubId || !env.githubSecret) throw new HttpError(503, "oauth_setup");
  const state = randomBytes(24).toString("base64url"); (await cookies()).set("nx_gh", state, { httpOnly: true, secure: u.protocol === "https:", sameSite: "lax", maxAge: 600, path: "/api/github" });
  const to = new URL("https://github.com/login/oauth/authorize"); to.searchParams.set("client_id", env.githubId); to.searchParams.set("scope", "repo"); to.searchParams.set("state", state);
  return Response.redirect(to, 302);
});
