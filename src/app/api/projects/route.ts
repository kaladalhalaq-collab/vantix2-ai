import { requireMe, userDb, audit } from "@/lib/db";
import { HttpError, json, route, str } from "@/lib/http";
import { tokenOf } from "@/lib/connections";
import * as github from "@/lib/github";
export const GET = route(async () => {
  await requireMe(); const db = await userDb();
  const { data, error } = await db.from("nx_projects").select("id,name,description,repo,branch,default_branch,vercel,updated_at,nx_changes(count)").order("updated_at", { ascending: false });
  if (error) throw new HttpError(500, "schema");
  return { projects: (data ?? []).map(({ nx_changes, ...p }) => ({ ...p, changes: (nx_changes as unknown as { count: number }[])[0]?.count ?? 0 })) };
});
/** mode "import": an existing repository; "repo": a new private repository; "blank": files only, connect later. */
export const POST = route(async (req) => {
  const me = await requireMe(["project", 20, 3600]), b = await json(req), name = str(b.name, 80).trim(), description = str(b.description, 600).trim();
  let r: github.Repo | null = null;
  if (b.mode === "import") { if (typeof b.repo !== "string" || !/^[\w.-]+\/[\w.-]+$/.test(b.repo)) throw new HttpError(400, "repo"); r = await github.repo(await tokenOf(me.id, "github"), b.repo); }
  else if (b.mode === "repo") { if (!/^[\w.-]{1,90}$/.test(name)) throw new HttpError(400, "repo_name"); r = await github.createRepo(await tokenOf(me.id, "github"), name, description); await audit(me.id, "repo.create", { repo: r.full_name }); }
  if (!r && !name) throw new HttpError(400, "name");
  const t = r ? await tokenOf(me.id, "github") : "", sha = r ? await github.headOf(t, r.full_name, r.default_branch).catch((e) => { if (e instanceof HttpError && ["gh_missing", "gh_bad"].includes(e.code)) throw new HttpError(400, "repo_empty"); throw e; }) : null;
  const { data, error } = await (await userDb()).from("nx_projects").insert({ user_id: me.id, name: name || r!.name, description: description || (r?.description ?? "").slice(0, 600), ...(r ? { repo: r.full_name, repo_id: r.id, default_branch: r.default_branch, branch: r.default_branch, base_sha: sha } : {}) }).select("id").single();
  if (error) throw new HttpError(400, "save", error.message);
  return { id: data.id };
});
