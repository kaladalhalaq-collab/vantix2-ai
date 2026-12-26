import "server-only";
import { unzipSync } from "fflate";
import { userDb, type Me } from "./db";
import { job } from "./job";
import { HttpError, uuid } from "./http";
import { tokenOf } from "./connections";
import * as github from "./github";

export type ProjectSettings = { instructions?: string; devCommand?: string; openNetwork?: boolean };
export type Project = { id: string; user_id: string; name: string; description: string; repo: string | null; repo_id: number | null; default_branch: string; branch: string; base_sha: string | null; vercel: { projectId: string; teamId: string | null; name: string } | null; settings: ProjectSettings; sandbox: { url?: string | null; cmd?: string; port?: number; at?: string } | null; created_at: string; updated_at: string };
export type Change = { path: string; op: "write" | "delete"; content: string | null; by: "user" | "agent" | "run"; updated_at: string };
export type Entry = { size: number; data: Uint8Array | null };
export type Snapshot = Map<string, Entry>;
const FILE_MAX = 1_500_000, ZIP_MAX = 60_000_000, RAW_MAX = 220_000_000;

export async function getProject(id: unknown): Promise<Project> {
  const by = job.getStore(); let q = (await userDb()).from("nx_projects").select("*").eq("id", uuid(id)); if (by) q = q.eq("user_id", by.user);
  const { data } = await q.maybeSingle();
  if (!data) throw new HttpError(404, "project");
  return data as Project;
}
/** The repository exactly as it is at one commit. Immutable, so it is kept in memory between requests. */
const cache = new Map<string, Promise<Snapshot>>();
export function snapshot(me: Me, p: Project): Promise<Snapshot> {
  if (!p.repo || !p.base_sha) return Promise.resolve(new Map());
  const key = `${me.id}:${p.repo}@${p.base_sha}`;
  const hit = cache.get(key);
  if (hit) { cache.delete(key); cache.set(key, hit); return hit; }
  const job = (async () => {
    const zip = await github.archive(await tokenOf(me.id, "github"), p.repo!, p.base_sha!, ZIP_MAX);
    const map: Snapshot = new Map(); let raw = 0;
    const strip = (n: string) => n.slice(n.indexOf("/") + 1);
    const got = unzipSync(zip, { filter: (f) => { const n = strip(f.name); if (!n || n.endsWith("/")) return false; raw += f.originalSize; if (raw > RAW_MAX) throw new HttpError(413, "repo_big"); map.set(n, { size: f.originalSize, data: null }); return f.originalSize <= FILE_MAX; } });
    for (const [n, d] of Object.entries(got)) map.set(strip(n), { size: d.length, data: d });
    return map;
  })();
  cache.set(key, job);
  job.catch(() => cache.delete(key));
  while (cache.size > 4) cache.delete(cache.keys().next().value!);
  return job;
}
export async function changes(p: Project): Promise<Change[]> {
  const { data, error } = await (await userDb()).from("nx_changes").select("path,op,content,by,updated_at").eq("project_id", p.id).order("path");
  if (error) throw new HttpError(500, "schema");
  return data as Change[];
}
export const asText = (d: Uint8Array | null): string | null => { if (!d) return null; if (d.subarray(0, 8000).includes(0)) return null; return Buffer.from(d).toString("utf8"); };

export type FileInfo = { path: string; size: number; status: "same" | "new" | "edited" | "deleted" };
export class Workspace {
  constructor(readonly me: Me, readonly project: Project, private base: Snapshot, private over: Map<string, Change>) {}
  static async open(me: Me, project: Project) { const [b, c] = await Promise.all([snapshot(me, project), changes(project)]); return new Workspace(me, project, b, new Map(c.map((x) => [x.path, x]))); }
  has(path: string) { const c = this.over.get(path); return c ? c.op === "write" : this.base.has(path); }
  files(withDeleted = false): FileInfo[] {
    const out: FileInfo[] = [];
    this.base.forEach((e, path) => { const c = this.over.get(path); if (!c) out.push({ path, size: e.size, status: "same" }); else if (c.op === "write") out.push({ path, size: Buffer.byteLength(c.content ?? ""), status: "edited" }); else if (withDeleted) out.push({ path, size: 0, status: "deleted" }); });
    this.over.forEach((c, path) => { if (!this.base.has(path) && c.op === "write") out.push({ path, size: Buffer.byteLength(c.content ?? ""), status: "new" }); });
    return out.sort((a, b) => a.path.localeCompare(b.path));
  }
  /** null: no such file. `binary`: exists but is not editable text (or is too large). */
  read(path: string): { text: string; binary: false } | { text: null; binary: true } | null {
    const c = this.over.get(path);
    if (c) return c.op === "write" ? { text: c.content ?? "", binary: false } : null;
    const e = this.base.get(path); if (!e) return null;
    const t = asText(e.data); return t === null ? { text: null, binary: true } : { text: t, binary: false };
  }
  original(path: string) { return asText(this.base.get(path)?.data ?? null); }
  originalBytes(path: string) { return this.base.get(path)?.data ?? null; }
  changes() { return [...this.over.values()]; }
  private async put(c: Omit<Change, "updated_at">) {
    const row = { ...c, updated_at: new Date().toISOString() };
    const { error } = await (await userDb()).from("nx_changes").upsert({ ...row, project_id: this.project.id, user_id: this.me.id });
    if (error) throw new HttpError(400, "save", error.message);
    this.over.set(c.path, row);
  }
  async write(path: string, content: string, by: Change["by"]) {
    if (Buffer.byteLength(content) > FILE_MAX) throw new HttpError(413, "file_big");
    // a file cannot sit where a folder is, and the other way round
    if (this.files().some((f) => f.path.startsWith(`${path}/`) || path.startsWith(`${f.path}/`))) throw new HttpError(409, "file_folder");
    if (this.base.has(path) && this.original(path) === content) return this.discard([path]);
    await this.put({ path, op: "write", content, by });
  }
  async remove(path: string, by: Change["by"]) { if (!this.has(path)) throw new HttpError(404, "file"); if (this.base.has(path)) await this.put({ path, op: "delete", content: null, by }); else await this.discard([path]); }
  async rename(from: string, to: string, by: Change["by"]) {
    const f = this.read(from); if (!f) throw new HttpError(404, "file"); if (f.binary) throw new HttpError(400, "binary"); if (this.has(to)) throw new HttpError(409, "exists");
    await this.write(to, f.text, by); await this.remove(from, by);
  }
  async discard(paths: string[] | null) {
    let q = (await userDb()).from("nx_changes").delete().eq("project_id", this.project.id);
    if (paths) q = q.in("path", paths);
    const { error } = await q; if (error) throw new HttpError(400, "save", error.message);
    if (paths) paths.forEach((p) => this.over.delete(p)); else this.over.clear();
  }
  search(q: string, under = "", max = 80) {
    const needle = q.toLowerCase(), hits: { path: string; line: number; text: string }[] = [], names: string[] = [];
    for (const f of this.files()) {
      if (under && !f.path.startsWith(under)) continue;
      if (f.path.toLowerCase().includes(needle)) names.push(f.path);
      if (hits.length >= max || f.size > 400_000) continue;
      const t = this.read(f.path)?.text; if (!t || !t.toLowerCase().includes(needle)) continue;
      t.split("\n").some((l, i) => { if (l.toLowerCase().includes(needle)) hits.push({ path: f.path, line: i + 1, text: l.trim().slice(0, 200) }); return hits.length >= max; });
    }
    return { names: names.slice(0, 60), hits };
  }
}
export async function openWorkspace(me: Me, id: unknown) { return Workspace.open(me, await getProject(id)); }
export async function touch(id: string, patch: Partial<Project> = {}) { await (await userDb()).from("nx_projects").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id); }
