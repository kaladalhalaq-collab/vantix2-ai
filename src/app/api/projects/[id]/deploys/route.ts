import { requireMe, audit } from "@/lib/db";
import { HttpError, json, route } from "@/lib/http";
import { tokenOf } from "@/lib/connections";
import * as vercel from "@/lib/vercel";
import { getProject, touch } from "@/lib/workspace";
type P = { id: string };
const linked = async (id: string) => { const p = await getProject(id); if (!p.vercel) throw new HttpError(400, "no_vercel"); return { p, v: p.vercel }; };
export const GET = route<P>(async (req, { id }) => {
  const me = await requireMe(), { v } = await linked(id), t = await tokenOf(me.id, "vercel"), d = new URL(req.url).searchParams.get("deployment");
  if (d) { const [deployment, logs] = await Promise.all([vercel.deployment(t, v.teamId, d), vercel.logs(t, v.teamId, d).catch(() => [])]); return { deployment, logs }; }
  return { deployments: await vercel.deployments(t, v.teamId, v.projectId) };
});
/** Deploys what is on GitHub. Production needs its own confirmation. The state shown always comes from Vercel. */
export const POST = route<P>(async (req, { id }) => {
  const me = await requireMe(["deploy", 10, 600]), b = await json(req);
  if (b.action === "create") { const p = await getProject(id); if (!p.repo || b.confirm !== true) throw new HttpError(400, p.repo ? "confirm" : "repo"); const t = await tokenOf(me.id, "vercel"), v = await vercel.createProject(t, null, p.name.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || `vantix-${p.id.slice(0, 8)}`, p.repo); await touch(p.id, { vercel: { projectId: v.id, teamId: null, name: v.name } }); await audit(me.id, "vercel.create", { name: v.name }, p.id); return { name: v.name }; }
  const { p, v } = await linked(id), production = b.production === true;
  if (b.confirm !== true) throw new HttpError(400, "confirm"); if (!p.repo_id) throw new HttpError(400, "repo");
  const d = await vercel.deploy(await tokenOf(me.id, "vercel"), v.teamId, { name: v.name, project: v.projectId, repoId: p.repo_id, ref: production ? p.default_branch : p.branch, production });
  await audit(me.id, production ? "deploy.production" : "deploy.preview", { id: d.id, ref: production ? p.default_branch : p.branch }, p.id);
  return { deployment: d };
});
