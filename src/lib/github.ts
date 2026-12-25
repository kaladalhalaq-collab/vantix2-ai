import "server-only";
import { HttpError } from "./http";
const API = process.env.GITHUB_API_URL ?? "https://api.github.com";
const headers = (token: string) => ({ Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "nexus-ai" });
const enc = (p: string) => p.split("/").map(encodeURIComponent).join("/");

export async function gh<T>(token: string, path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let r: Response;
  try { r = await fetch(API + path, { method: init.method ?? "GET", headers: { ...headers(token), ...(init.body ? { "Content-Type": "application/json" } : {}) }, body: init.body ? JSON.stringify(init.body) : undefined, cache: "no-store", signal: AbortSignal.timeout(25_000) }); }
  catch { throw new HttpError(502, "gh_down"); }
  if (r.status === 204) return null as T;
  const b = await r.json().catch(() => null) as (T & { message?: string; errors?: { message?: string }[] }) | null;
  if (r.ok) return b as T;
  const m = [b?.message, ...(b?.errors ?? []).map((e) => e.message)].filter(Boolean).join(": ").slice(0, 240);
  if (r.status === 401) throw new HttpError(409, "connect_github");
  if (r.status === 429 || (r.status === 403 && r.headers.get("x-ratelimit-remaining") === "0")) throw new HttpError(429, "gh_rate");
  throw new HttpError(r.status === 404 ? 404 : r.status === 403 ? 403 : 400, r.status === 404 ? "gh_missing" : r.status === 403 ? "gh_denied" : "gh_bad", m);
}
export type Repo = { id: number; full_name: string; name: string; private: boolean; description: string | null; default_branch: string; language: string | null; pushed_at: string; stargazers_count: number; html_url: string; permissions?: { push?: boolean } };
export const user = (t: string) => gh<{ login: string; name: string | null; avatar_url: string }>(t, "/user");
export async function repos(t: string): Promise<Repo[]> {
  const out: Repo[] = [];
  for (let p = 1; p <= 4; p++) { const l = await gh<Repo[]>(t, `/user/repos?per_page=100&sort=pushed&page=${p}`); out.push(...l); if (l.length < 100) break; }
  return out;
}
export const repo = (t: string, r: string) => gh<Repo>(t, `/repos/${r}`);
export const createRepo = (t: string, name: string, description: string) => gh<Repo>(t, "/user/repos", { method: "POST", body: { name, description, private: true, auto_init: true } });
export const branches = async (t: string, r: string) => (await gh<{ name: string; commit: { sha: string }; protected: boolean }[]>(t, `/repos/${r}/branches?per_page=100`)).map((b) => ({ name: b.name, sha: b.commit.sha, protected: b.protected }));
export const headOf = async (t: string, r: string, b: string) => (await gh<{ object: { sha: string } }>(t, `/repos/${r}/git/ref/heads/${enc(b)}`)).object.sha;
export const commits = async (t: string, r: string, b: string) => (await gh<{ sha: string; html_url: string; commit: { message: string; author: { name: string; date: string } }; author: { avatar_url: string } | null }[]>(t, `/repos/${r}/commits?sha=${encodeURIComponent(b)}&per_page=30`)).map((c) => ({ sha: c.sha, url: c.html_url, message: c.commit.message, author: c.commit.author.name, date: c.commit.author.date }));
export const changedBetween = async (t: string, r: string, a: string, b: string) => (await gh<{ files?: { filename: string }[] }>(t, `/repos/${r}/compare/${a}...${b}`)).files?.map((f) => f.filename) ?? [];
/** One commit through the Git Data API. The branch moves forward only (never forced). */
export async function commit(t: string, r: string, o: { base: string; branch: string; create: boolean; message: string; files: { path: string; content: string | null }[] }) {
  const parent = await gh<{ tree: { sha: string } }>(t, `/repos/${r}/git/commits/${o.base}`);
  const tree = await gh<{ sha: string }>(t, `/repos/${r}/git/trees`, { method: "POST", body: { base_tree: parent.tree.sha, tree: o.files.map((f) => (f.content === null ? { path: f.path, mode: "100644", type: "blob", sha: null } : { path: f.path, mode: "100644", type: "blob", content: f.content })) } });
  const c = await gh<{ sha: string; html_url: string }>(t, `/repos/${r}/git/commits`, { method: "POST", body: { message: o.message, tree: tree.sha, parents: [o.base] } });
  if (o.create) await gh(t, `/repos/${r}/git/refs`, { method: "POST", body: { ref: `refs/heads/${o.branch}`, sha: c.sha } });
  else await gh(t, `/repos/${r}/git/refs/heads/${enc(o.branch)}`, { method: "PATCH", body: { sha: c.sha, force: false } });
  return { sha: c.sha, url: c.html_url };
}
export const pull = (t: string, r: string, b: { title: string; body: string; head: string; base: string }) => gh<{ number: number; html_url: string }>(t, `/repos/${r}/pulls`, { method: "POST", body: b });
export const pulls = async (t: string, r: string) => (await gh<{ number: number; title: string; html_url: string; state: string; head: { ref: string }; base: { ref: string } }[]>(t, `/repos/${r}/pulls?state=open&per_page=20`)).map((p) => ({ number: p.number, title: p.title, url: p.html_url, head: p.head.ref, base: p.base.ref }));
export async function archive(t: string, r: string, sha: string, limit: number): Promise<Uint8Array> {
  const res = await fetch(`${API}/repos/${r}/zipball/${sha}`, { headers: headers(t), cache: "no-store", signal: AbortSignal.timeout(60_000) }).catch(() => null);
  if (!res?.ok || !res.body) throw new HttpError(res?.status === 401 ? 409 : 502, res?.status === 401 ? "connect_github" : "gh_down");
  const parts: Uint8Array[] = []; let n = 0;
  for await (const c of res.body as unknown as AsyncIterable<Uint8Array>) { n += c.length; if (n > limit) { await res.body.cancel().catch(() => {}); throw new HttpError(413, "repo_big"); } parts.push(c); }
  return Buffer.concat(parts);
}
/** A short-lived signed download address: the sandbox gets the code without ever seeing the account's token. */
export async function tarballUrl(t: string, r: string, sha: string) {
  const res = await fetch(`${API}/repos/${r}/tarball/${sha}`, { headers: headers(t), redirect: "manual", signal: AbortSignal.timeout(20_000) }).catch(() => null);
  const u = res?.headers.get("location");
  if (!u) throw new HttpError(502, "gh_down");
  return u;
}
