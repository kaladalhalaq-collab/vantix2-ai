import { requireMe, userDb, audit } from "@/lib/db";
import { HttpError, json, route, str } from "@/lib/http";
import { cleanBranch } from "@/lib/policy";
import { tokenOf } from "@/lib/connections";
import * as github from "@/lib/github";
import { changes, getProject, touch } from "@/lib/workspace";
import { sandboxReady } from "@/lib/env";
type P = { id: string };
export const GET = route<P>(async (_r, { id }) => {
  const me = await requireMe(), p = await getProject(id), db = await userDb();
  const [c, a, runs, conv] = await Promise.all([changes(p), db.from("nx_audit").select("id,action,detail,at").eq("project_id", p.id).order("at", { ascending: false }).limit(40), db.from("nx_runs").select("id,cmd,by,status,exit_code,ms,created_at").eq("project_id", p.id).order("created_at", { ascending: false }).limit(20), db.from("nx_conversations").select("id,title,model,updated_at").eq("project_id", p.id).order("updated_at", { ascending: false }).limit(30)]);
  return { project: p, changes: c.length, activity: a.data ?? [], runs: runs.data ?? [], sessions: conv.data ?? [], canRun: sandboxReady() && (me.can_run || me.role !== "member") };
});
export const PATCH = route<P>(async (req, { id }) => {
  const me = await requireMe(), p = await getProject(id), b = await json(req), set: Partial<typeof p> = {};
  if (typeof b.name === "string") { const n = str(b.name, 80).trim(); if (!n) throw new HttpError(400, "name"); set.name = n; }
  if (typeof b.description === "string") set.description = str(b.description, 600).trim();
  if (b.settings && typeof b.settings === "object") { const s = b.settings as Record<string, unknown>; set.settings = { instructions: str(s.instructions, 6000).trim() || undefined, devCommand: str(s.devCommand, 200).trim() || undefined, openNetwork: s.openNetwork === true }; if (set.settings.openNetwork !== !!p.settings.openNetwork) await audit(me.id, "settings.network", { open: set.settings.openNetwork }, p.id); }
  if (b.vercel === null) set.vercel = null;
  else if (b.vercel && typeof b.vercel === "object") { const v = b.vercel as Record<string, unknown>; set.vercel = { projectId: str(v.projectId, 80), teamId: v.teamId ? str(v.teamId, 80) : null, name: str(v.name, 120) }; }
  // connect a repository to a project that has none
  if (typeof b.repo === "string" && !p.repo) { const t = await tokenOf(me.id, "github"), r = await github.repo(t, b.repo); Object.assign(set, { repo: r.full_name, repo_id: r.id, default_branch: r.default_branch, branch: r.default_branch, base_sha: await github.headOf(t, r.full_name, r.default_branch) }); }
  // switch branch or take the newest commit; refused while uncommitted edits would sit on other code
  if (b.branch !== undefined || b.sync) {
    if (!p.repo) throw new HttpError(400, "repo");
    const br = b.branch !== undefined ? cleanBranch(b.branch) : p.branch; if (!br) throw new HttpError(400, "branch");
    const t = await tokenOf(me.id, "github"), head = await github.headOf(t, p.repo, br), mine = (await changes(p)).map((c) => c.path);
    if (mine.length && head !== p.base_sha) { if (br !== p.branch) throw new HttpError(409, "dirty"); const theirs = await github.changedBetween(t, p.repo, p.base_sha!, head), both = mine.filter((x) => theirs.includes(x)); if (both.length) throw new HttpError(409, "conflict", both.slice(0, 8).join(", ")); }
    Object.assign(set, { branch: br, base_sha: head });
  }
  if (Object.keys(set).length) await touch(p.id, set);
  return { project: await getProject(id) };
});
/** Removes the project from this app only. The GitHub repository and the Vercel project are never touched. */
export const DELETE = route<P>(async (_r, { id }) => { const me = await requireMe(), p = await getProject(id); await (await userDb()).from("nx_projects").delete().eq("id", p.id); await audit(me.id, "project.delete", { name: p.name, repo: p.repo }); });
