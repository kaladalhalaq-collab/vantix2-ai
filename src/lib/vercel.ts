import "server-only";
import { HttpError } from "./http";
const API = process.env.VERCEL_API_URL ?? "https://api.vercel.com";
async function vc<T>(token: string, path: string, team?: string | null, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const u = new URL(API + path); if (team) u.searchParams.set("teamId", team);
  let r: Response;
  try { r = await fetch(u, { method: init.method ?? "GET", headers: { Authorization: `Bearer ${token}`, ...(init.body ? { "Content-Type": "application/json" } : {}) }, body: init.body ? JSON.stringify(init.body) : undefined, cache: "no-store", signal: AbortSignal.timeout(25_000) }); }
  catch { throw new HttpError(502, "vc_down"); }
  const b = await r.json().catch(() => null) as (T & { error?: { message?: string; invalidToken?: boolean } }) | null;
  if (r.ok) return b as T;
  if (r.status === 401 || b?.error?.invalidToken) throw new HttpError(409, "connect_vercel");
  if (r.status === 429) throw new HttpError(429, "vc_rate");
  throw new HttpError(r.status === 404 ? 404 : r.status === 403 ? 403 : 400, r.status === 403 ? "vc_denied" : r.status === 404 ? "vc_missing" : "vc_bad", b?.error?.message?.slice(0, 240));
}
export const user = async (t: string) => (await vc<{ user: { username: string; name: string | null } }>(t, "/v2/user")).user;
export type VProject = { id: string; name: string; framework: string | null; teamId: string | null; team: string | null; repo: string | null; updatedAt: number };
export async function projects(t: string): Promise<VProject[]> {
  const teams = await vc<{ teams: { id: string; name: string }[] }>(t, "/v2/teams?limit=20").then((x) => x.teams, () => []);
  type P = { projects: { id: string; name: string; framework: string | null; updatedAt: number; link?: { type?: string; org?: string; repo?: string } }[] };
  const scopes: { id: string | null; name: string | null }[] = [{ id: null, name: null }, ...teams];
  const lists = await Promise.all(scopes.map((s) => vc<P>(t, "/v9/projects?limit=100", s.id).then((x) => x.projects.map((p): VProject => ({ id: p.id, name: p.name, framework: p.framework, teamId: s.id, team: s.name, repo: p.link?.repo ? `${p.link.org ? `${p.link.org}/` : ""}${p.link.repo}` : null, updatedAt: p.updatedAt })), (e) => { if (e instanceof HttpError && e.code === "connect_vercel") throw e; return []; })));
  const seen = new Map<string, VProject>();
  lists.flat().forEach((p) => { if (!seen.has(p.id) || p.teamId) seen.set(p.id, p); });
  return [...seen.values()].sort((a, b) => b.updatedAt - a.updatedAt);
}
export const createProject = (t: string, team: string | null, name: string, repo: string) => vc<{ id: string; name: string }>(t, "/v11/projects", team, { method: "POST", body: { name, gitRepository: { type: "github", repo } } });
export type Deployment = { id: string; url: string | null; state: string; target: string | null; createdAt: number; ready: number | null; branch: string | null; sha: string | null; message: string | null; error: string | null };
type RawD = { uid?: string; id?: string; url?: string; state?: string; readyState?: string; target?: string | null; created?: number; createdAt?: number; ready?: number; meta?: Record<string, string>; errorMessage?: string };
const shape = (d: RawD): Deployment => ({ id: (d.uid ?? d.id)!, url: d.url ? `https://${d.url}` : null, state: d.readyState ?? d.state ?? "UNKNOWN", target: d.target ?? null, createdAt: d.created ?? d.createdAt ?? 0, ready: d.ready ?? null, branch: d.meta?.githubCommitRef ?? null, sha: d.meta?.githubCommitSha ?? null, message: d.meta?.githubCommitMessage ?? null, error: d.errorMessage ?? null });
export const deployments = async (t: string, team: string | null, project: string) => (await vc<{ deployments: RawD[] }>(t, `/v6/deployments?projectId=${encodeURIComponent(project)}&limit=20`, team)).deployments.map(shape);
export const deployment = async (t: string, team: string | null, id: string) => shape(await vc<RawD>(t, `/v13/deployments/${encodeURIComponent(id)}`, team));
export async function logs(t: string, team: string | null, id: string) {
  const l = await vc<{ type: string; created?: number; text?: string; payload?: { text?: string } }[]>(t, `/v3/deployments/${encodeURIComponent(id)}/events?limit=400&builds=1&direction=forward`, team);
  return (Array.isArray(l) ? l : []).map((e) => ({ at: e.created ?? 0, err: e.type === "stderr" || e.type === "fatal", text: (e.text ?? e.payload?.text ?? "").slice(0, 2000) })).filter((e) => e.text);
}
export const deploy = async (t: string, team: string | null, o: { name: string; project: string; repoId: number; ref: string; production: boolean }) => shape(await vc<RawD>(t, "/v13/deployments", team, { method: "POST", body: { name: o.name, project: o.project, gitSource: { type: "github", repoId: o.repoId, ref: o.ref }, ...(o.production ? { target: "production" } : {}) } }));
