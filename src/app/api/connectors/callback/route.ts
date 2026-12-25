import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getMe, audit } from "@/lib/db";
import { HttpError } from "@/lib/http";
import { finish, originOf, rowOf } from "@/lib/mcp";
export const maxDuration = 60;
/** Back from the service's own sign-in page. The state ties the answer to this browser, this member and this connector. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams, jar = await cookies(), state = jar.get("nx_mcp")?.value, me = await getMe();
  jar.delete({ name: "nx_mcp", path: "/api/connectors" });
  let to = "/connect?mcp_error=mcp_auth";
  if (me?.status === "active" && state && state === q.get("state") && q.get("code")) {
    try { const r = await rowOf(me.id, state.slice(0, 36)); await finish(r, originOf(req), q); await audit(me.id, "connect", { provider: r.name }); to = `/connect?mcp=${encodeURIComponent(r.name)}`; }
    catch (e) { if (e instanceof HttpError) to = `/connect?mcp_error=${e.code}`; }
  }
  redirect(to);
}
