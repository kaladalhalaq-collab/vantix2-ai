import { requireMe, audit } from "@/lib/db";
import { HttpError, json, route, str } from "@/lib/http";
import { cleanBranch } from "@/lib/policy";
import { tokenOf } from "@/lib/connections";
import * as github from "@/lib/github";
import { getProject, openWorkspace, touch } from "@/lib/workspace";
type P = { id: string };
export const maxDuration = 60;
export const GET = route<P>(async (_r, { id }) => {
  const me = await requireMe(), p = await getProject(id); if (!p.repo) throw new HttpError(400, "repo");
  const t = await tokenOf(me.id, "github"), [b, c, pr] = await Promise.all([github.branches(t, p.repo), github.commits(t, p.repo, p.branch), github.pulls(t, p.repo).catch(() => [])]);
  return { branches: b, commits: c, pulls: pr, branch: p.branch, behind: (b.find((x) => x.name === p.branch)?.sha ?? p.base_sha) !== p.base_sha };
});
/** Nothing reaches GitHub except through this route, and only with the user's own `confirm`. */
export const POST = route<P>(async (req, { id }) => {
  const me = await requireMe(["git", 20, 300]), b = await json(req);
  if (b.confirm !== true) throw new HttpError(400, "confirm");
  const w = await openWorkspace(me, id), p = w.project; if (!p.repo || !p.base_sha) throw new HttpError(400, "repo");
  const t = await tokenOf(me.id, "github");
  if (b.action === "commit") {
    const branch = cleanBranch(b.branch), message = str(b.message, 2000).trim(); if (!branch) throw new HttpError(400, "branch"); if (!message) throw new HttpError(400, "message_empty");
    const pick = Array.isArray(b.paths) ? new Set(b.paths.map(String)) : null, all = w.changes(), take = all.filter((c) => !pick || pick.has(c.path)); if (!take.length) throw new HttpError(400, "no_changes");
    if (branch === p.default_branch && b.toDefault !== true) throw new HttpError(400, "confirm_default");
    const heads = await github.branches(t, p.repo), have = heads.find((x) => x.name === branch);
    let base = p.base_sha;
    if (have && have.sha !== base) {
      if (branch !== p.branch) throw new HttpError(409, "branch_exists");
      const theirs = await github.changedBetween(t, p.repo, base, have.sha), both = all.map((c) => c.path).filter((x) => theirs.includes(x));
      if (both.length) throw new HttpError(409, "conflict", both.slice(0, 8).join(", "));
      base = have.sha;
    }
    const c = await github.commit(t, p.repo, { base, branch, create: !have, message, files: take.map((x) => ({ path: x.path, content: x.op === "delete" ? null : x.content ?? "" })) });
    await touch(p.id, { branch, base_sha: c.sha }); await w.discard(take.map((x) => x.path));
    await audit(me.id, "commit", { branch, sha: c.sha, files: take.length, message: message.slice(0, 200) }, p.id);
    return { ...c, branch };
  }
  if (b.action === "pull") {
    const title = str(b.title, 200).trim(); if (!title) throw new HttpError(400, "message_empty"); if (p.branch === p.default_branch) throw new HttpError(400, "same_branch");
    const r = await github.pull(t, p.repo, { title, body: str(b.body, 8000), head: p.branch, base: p.default_branch });
    await audit(me.id, "pull", { number: r.number, url: r.html_url }, p.id); return { number: r.number, url: r.html_url };
  }
  throw new HttpError(400, "action");
});
