import "server-only";
import { Sandbox, type NetworkPolicy } from "@vercel/sandbox";
import { adminDb, audit, type Me } from "./db";
import { env, sandboxReady } from "./env";
import { HttpError } from "./http";
import { isFree } from "./policy";
import { tokenOf } from "./connections";
import { tarballUrl } from "./github";
import { asText, touch, type Project, type Workspace } from "./workspace";

// Every command runs in the project's own Firecracker microVM, never on this server. It holds the code only: no app
// secret, no GitHub token, no model key.
const PORTS = [3000, 5173, 8000, 8080];
const IDLE = 20 * 60_000, OUT_MAX = 100_000;
const ALLOW = ["registry.npmjs.org", "*.npmjs.org", "registry.yarnpkg.com", "*.yarnpkg.com", "pypi.org", "files.pythonhosted.org", "github.com", "codeload.github.com", "*.githubusercontent.com", "fonts.googleapis.com", "fonts.gstatic.com", "binaries.prisma.sh", "nodejs.org", "*.vercel-storage.com"];
const SKIP = ["node_modules", ".git", ".next", "dist", "build", "out", "coverage", ".turbo", ".cache", "__pycache__", ".venv", "venv", ".svelte-kit", ".nuxt", ".pytest_cache"];
export const creds = () => env.sandbox ?? {};
const nameOf = (p: Project) => `nx-${p.id}`;
const policy = (w: Workspace): NetworkPolicy => (w.project.settings.openNetwork || isFree(w.me) ? "allow-all" : { allow: ALLOW });
type Mark = { sha: string | null; at: string; written: string[] };

export function fail(e: unknown): never {
  if (e instanceof HttpError) throw e;
  const m = e instanceof Error ? e.message : String(e), s = (e as { response?: { status?: number } })?.response?.status;
  console.error("[app] sandbox", s ?? "", m.slice(0, 300));
  if (s === 401 || s === 403 || /oidc|credential|VERCEL_/i.test(m)) throw new HttpError(503, "sb_auth");
  if (s === 402 || s === 429) throw new HttpError(429, "sb_quota");
  throw new HttpError(502, "sb_down", m.slice(0, 200));
}
export function canRun(me: Me) { if (!sandboxReady()) throw new HttpError(503, "sb_setup"); if (!me.can_run && me.role === "member") throw new HttpError(403, "sb_denied"); }

/** The project's machine, running, with exactly the workspace's files in it. */
async function ready(w: Workspace) {
  const p = w.project;
  const sb = await Sandbox.getOrCreate({ ...creds(), name: nameOf(p), ports: PORTS, timeout: IDLE, resources: { vcpus: 2 }, networkPolicy: policy(w), persistent: true, snapshotExpiration: 3 * 86_400_000, keepLastSnapshots: { count: 1, deleteEvicted: true }, tags: { app: "nexus" } });
  await sb.updateNetworkPolicy(policy(w)).catch(() => {});
  const home = sb.cwd, dir = `${home}/app`, markPath = `${home}/.nexus.json`;
  const sh = async (script: string, e: Record<string, string> = {}) => { const r = await sb.runCommand({ cmd: "bash", args: ["-c", script], env: { DIR: dir, ...e }, timeoutMs: 120_000 }); if (r.exitCode) throw new HttpError(502, "sb_down", (await r.stderr()).slice(0, 200)); };
  const raw = await sb.readFileToBuffer({ path: markPath }).catch(() => null);
  let mark: Mark | null = null; try { mark = raw ? JSON.parse(raw.toString()) : null; } catch { /* rebuilt below */ }
  if (!mark || mark.sha !== p.base_sha) {
    // new base: replace the code, keep installed packages
    await sh(`mkdir -p "$DIR" && find "$DIR" -mindepth 1 -maxdepth 1 ! -name node_modules -exec rm -rf {} +`);
    if (p.repo && p.base_sha) await sh(`set -o pipefail; curl -fsSL "$SRC" | tar xz --strip-components=1 -C "$DIR"`, { SRC: await tarballUrl(await tokenOf(w.me.id, "github"), p.repo, p.base_sha) });
    mark = { sha: p.base_sha, at: "", written: [] };
  }
  const now = new Date().toISOString(), over = w.changes(), live = new Set(over.map((c) => c.path));
  const put = over.filter((c) => c.op === "write" && (c.updated_at > mark!.at || !mark!.written.includes(c.path))).map((c) => ({ path: `${dir}/${c.path}`, content: Buffer.from(c.content ?? "") }));
  const gone = over.filter((c) => c.op === "delete").map((c) => c.path);
  // edits that were discarded since the last run go back to the original
  for (const path of mark.written) if (!live.has(path)) { const o = w.originalBytes(path); if (o) put.push({ path: `${dir}/${path}`, content: Buffer.from(o) }); else gone.push(path); }
  if (put.length) await sb.writeFiles(put);
  if (gone.length) await sb.runCommand({ cmd: "rm", args: ["-f", "--", ...gone.map((g) => `${dir}/${g}`)] });
  await sb.writeFiles([{ path: markPath, content: Buffer.from(JSON.stringify({ sha: p.base_sha, at: now, written: [...live] } satisfies Mark)) }]);
  return { sb, dir };
}
/** Files a command created or changed (a lockfile, generated code) come back into the workspace. */
async function pullBack(w: Workspace, sb: Sandbox, dir: string, stamp: string) {
  const prune = SKIP.map((s) => `-name ${s}`).join(" -o ");
  const r = await sb.runCommand({ cmd: "bash", args: ["-c", `cd "$DIR" && find . \\( ${prune} \\) -prune -o -type f -newer "$STAMP" -size -500k -print | head -60`], env: { DIR: dir, STAMP: stamp }, timeoutMs: 20_000 });
  const paths = (await r.stdout()).split("\n").map((x) => x.replace(/^\.\//, "").trim()).filter((x) => x && !/\.(log|tsbuildinfo)$/.test(x) && !/(^|\/)\.env/.test(x) && x !== "next-env.d.ts");
  const out: string[] = [];
  for (const path of paths) { const b = await sb.readFileToBuffer({ path: `${dir}/${path}` }).catch(() => null), t = asText(b); if (t === null || w.read(path)?.text === t) continue; await w.write(path, t, "run").then(() => out.push(path), () => {}); }
  return out;
}
export type RunResult = { id: string; status: "done" | "failed" | "timeout" | "stopped"; exit: number | null; output: string; ms: number; files: string[] };
export async function run(w: Workspace, cmd: string, by: "user" | "agent", o: { signal: AbortSignal; onOut(text: string): void; timeoutMs?: number }): Promise<RunResult> {
  canRun(w.me);
  const t0 = Date.now(), limit = Math.min(o.timeoutMs ?? 180_000, 240_000);
  const { data: row } = await adminDb().from("nx_runs").insert({ project_id: w.project.id, user_id: w.me.id, cmd: cmd.slice(0, 2000), by }).select("id").single();
  await audit(w.me.id, "run", { cmd: cmd.slice(0, 500), by }, w.project.id);
  let output = "", status: RunResult["status"] = "failed", exit: number | null = null, files: string[] = [];
  const add = (s: string) => { if (output.length < OUT_MAX) { output += s; o.onOut(s); if (output.length >= OUT_MAX) { output += "\n[output cut]"; o.onOut("\n[output cut]"); } } };
  try {
    const { sb, dir } = await ready(w).catch(fail);
    const stamp = "/tmp/.nx-stamp"; await sb.runCommand({ cmd: "bash", args: ["-c", `touch ${stamp} && sleep 0.05`] });
    const c = await sb.runCommand({ cmd: "bash", args: ["-lc", cmd], cwd: dir, env: { CI: "1", FORCE_COLOR: "0", NEXT_TELEMETRY_DISABLED: "1" }, detached: true, timeoutMs: limit }).catch(fail);
    const stop = () => void c.kill("SIGKILL").catch(() => {}); o.signal.addEventListener("abort", stop);
    const timer = setTimeout(stop, limit);
    try { for await (const l of c.logs()) add(l.data); const f = await c.wait(); exit = f.exitCode; } finally { clearTimeout(timer); o.signal.removeEventListener("abort", stop); }
    status = o.signal.aborted ? "stopped" : Date.now() - t0 >= limit && exit !== 0 ? "timeout" : exit === 0 ? "done" : "failed";
    files = await pullBack(w, sb, dir, stamp).catch(() => []);
  } catch (e) { const h = e instanceof HttpError ? e : null; await adminDb().from("nx_runs").update({ status: "failed", output: output || (h?.code ?? "error"), ms: Date.now() - t0 }).eq("id", row?.id); throw h ?? new HttpError(502, "sb_down"); }
  await adminDb().from("nx_runs").update({ status, exit_code: exit, output, ms: Date.now() - t0 }).eq("id", row?.id);
  return { id: String(row?.id ?? ""), status, exit, output, ms: Date.now() - t0, files };
}
/** The project's dev server inside its machine; returns the public preview address once a port answers. */
export async function startPreview(w: Workspace, onOut: (s: string) => void) {
  canRun(w.me);
  let pkg: { scripts?: Record<string, string>; packageManager?: string } = {}; try { pkg = JSON.parse(w.read("package.json")?.text ?? "{}"); } catch { /* not a node project */ }
  const vite = /\bvite\b/.test(pkg.scripts?.dev ?? "");
  const pm = w.has("pnpm-lock.yaml") ? "pnpm" : w.has("yarn.lock") ? "yarn" : w.has("bun.lockb") || w.has("bun.lock") ? "bun" : "npm";
  const dev = w.project.settings.devCommand?.trim() || (pkg.scripts?.dev ? `${pm} run dev${vite ? " -- --host 0.0.0.0" : ""}` : w.has("index.html") ? "python3 -m http.server 8000" : "");
  if (!dev) throw new HttpError(400, "no_dev");
  const { sb, dir } = await ready(w).catch(fail);
  if (w.has("package.json")) {
    onOut(`$ ${pm} install\n`);
    const i = await sb.runCommand({ cmd: "bash", args: ["-lc", `[ -d node_modules ] && [ node_modules -nt package.json ] || { ${pm} install && touch node_modules; }`], cwd: dir, env: { CI: "" }, detached: true, timeoutMs: 200_000 }).catch(fail);
    for await (const l of i.logs()) onOut(l.data);
    if ((await i.wait()).exitCode) throw new HttpError(400, "install");
  }
  if (w.project.sandbox?.cmd) await sb.getCommand(w.project.sandbox.cmd).then((c) => c.kill("SIGKILL")).catch(() => {});
  onOut(`$ ${dev}\n`);
  const c = await sb.runCommand({ cmd: "bash", args: ["-lc", dev], cwd: dir, env: { PORT: "3000", HOSTNAME: "0.0.0.0", NEXT_TELEMETRY_DISABLED: "1", __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS: ".vercel.run" }, detached: true }).catch(fail);
  const probe = await sb.runCommand({ cmd: "bash", args: ["-c", `for i in $(seq 1 45); do for p in ${PORTS.join(" ")}; do if curl -s -o /dev/null -m 2 "http://localhost:$p/"; then echo $p; exit 0; fi; done; sleep 1; done; exit 1`], timeoutMs: 120_000 });
  const port = Number((await probe.stdout()).trim());
  if (!port) { const log = await Promise.race([c.output("both"), new Promise<string>((r) => setTimeout(() => r(""), 1500))]).catch(() => ""); onOut(log.slice(-4000)); await c.kill("SIGKILL").catch(() => {}); throw new HttpError(400, "dev_failed"); }
  const s = { url: sb.domain(port), cmd: c.cmdId, port, at: new Date().toISOString() };
  await touch(w.project.id, { sandbox: s }); await audit(w.me.id, "preview", { url: s.url, dev }, w.project.id);
  return s;
}
/** Live edits: pushes the current files into the running machine (the dev server reloads by itself). */
export async function syncPreview(w: Workspace) { canRun(w.me); await ready(w).catch(fail); }
export async function stopSandbox(me: Me, p: Project) {
  canRun(me);
  const sb = await Sandbox.get({ ...creds(), name: nameOf(p), resume: false }).catch(() => null);
  if (sb) await sb.stop().catch(() => {});
  await touch(p.id, { sandbox: null });
}
