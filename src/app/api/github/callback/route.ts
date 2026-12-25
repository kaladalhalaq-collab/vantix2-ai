import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getMe, audit } from "@/lib/db";
import { env } from "@/lib/env";
import { saveConnection } from "@/lib/connections";
import * as github from "@/lib/github";
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams, jar = await cookies(), state = jar.get("nx_gh")?.value, me = await getMe();
  jar.delete({ name: "nx_gh", path: "/api/github" });
  let to = "/connect?error=github";
  if (me?.status === "active" && state && state === q.get("state") && q.get("code")) {
    try {
      const r = await fetch("https://github.com/login/oauth/access_token", { method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" }, body: JSON.stringify({ client_id: env.githubId, client_secret: env.githubSecret, code: q.get("code") }) }).then((x) => x.json()) as { access_token?: string; refresh_token?: string; expires_in?: number };
      if (r.access_token) { const u = await github.user(r.access_token); await saveConnection(me.id, "github", { token: r.access_token, refresh: r.refresh_token, expires: r.expires_in ? Date.now() + r.expires_in * 1000 : undefined }, { login: u.login, name: u.name ?? u.login, avatar: u.avatar_url, via: "oauth" }); await audit(me.id, "connect", { provider: "github" }); to = "/connect?ok=github"; }
    } catch { /* shown as an error on the page */ }
  }
  redirect(to);
}
