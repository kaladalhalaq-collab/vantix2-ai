import "server-only";
import { Sandbox } from "@vercel/sandbox";
import type { Block, ToolDef } from "./ai/types";
import { HOSTS, KIT, SETUP, VX } from "./bench-kit";
import { adminDb, audit, userDb, type Me } from "./db";
import { FILE_MAX, mediaOf, type Att, type workFiles } from "./files";
import { HttpError } from "./http";
import { canRun, creds, fail } from "./sandbox";

// The chat's workspace: one private microVM per member, a folder per conversation, holding copies of the files the
// member attached there. Like the projects' machines it never receives an app secret or a token, and it reaches only
// the package, font and speech-model hosts.
const S = (description: string) => ({ type: "string", description });
const T = (name: string, description: string, properties: Record<string, unknown>, required: string[]): ToolDef => ({ name, description, input_schema: { type: "object", properties, required, additionalProperties: false } });
export const BENCH_TOOLS: ToolDef[] = [
  T("run_code", `Run Python or bash in the private workspace, where every attached file already is, in the current folder. It keeps its files between calls. Installed: Pillow, OpenCV, numpy, pandas, openpyxl, python-docx, python-pptx, pypdf, pypdfium2, matplotlib, reportlab, ffmpeg (no ffprobe); add others with "uv pip install --python $(which python) NAME".
Use the ready module vx instead of writing these yourself:
- vx.load(path) opens a picture upright; vx.save(img, path).
- vx.text(img, "text", box=(left, top, right, bottom) as fractions 0..1, font_name="Cairo", bold=False, size=None, color=None, align="center", valign="middle", shadow=True) returns a new picture with Arabic, English or mixed text, wrapped and fitted. Fonts: Cairo, Tajawal, Amiri, ArefRuqaa, ReemKufi, Lalezar, Montserrat, PlayfairDisplay. Never draw Arabic with ImageDraw or matplotlib directly: the letters come out broken. For text on a video, draw it on a transparent PNG with vx.text and overlay it with ffmpeg.
- vx.info(path) length, size and sound of a video; vx.transcribe(path, language="ar" or None, start=0, end=None) what is said in it, with times (at most about 5 minutes of sound per call).`, { language: { type: "string", enum: ["python", "bash"] }, code: S("The whole script"), reason: S("What this does, in a few plain words in the user's language") }, ["language", "code", "reason"]),
  T("view", "Look at files in the workspace: pictures, PDF pages, or frames of a video. Always look at a picture or video you made before sending it.", { paths: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 4, description: "File names" }, from: { type: "number", description: "Video: start second. PDF: first page" }, to: { type: "number", description: "Video: end second. PDF: last page" } }, ["paths"]),
  T("send_file", "Give the user a finished file from the workspace. It appears in the chat with a save button. Nothing in the workspace is visible to the user until it is sent.", { path: S("File name in the workspace"), name: S("Name the user sees, with its extension") }, ["path"]),
];
export const isBench = (n: string) => BENCH_TOOLS.some((t) => t.name === n);
export type BenchOut = { text: string; error?: boolean; files?: Att[]; shown?: Block[] };
type Files = Omit<ReturnType<typeof workFiles>, "names">;

const bucket = () => adminDb().storage;
let widened: Promise<void> | null = null;
/** The attachments bucket was made for pictures, PDF and text up to 20 MB. Widens it once so videos and documents fit; it stays private. */
export const openBucket = () => (widened ??= (async () => {
  const { data } = await bucket().getBucket("nx-files"); if (!data) throw new HttpError(500, "schema");
  if (!data.allowed_mime_types?.length && (!data.file_size_limit || data.file_size_limit >= FILE_MAX)) return;
  const { error } = await bucket().updateBucket("nx-files", { public: false, allowedMimeTypes: null, fileSizeLimit: FILE_MAX });
  if (error) { const again = await bucket().updateBucket("nx-files", { public: false, allowedMimeTypes: null, fileSizeLimit: data.file_size_limit ?? null }); if (again.error) throw new HttpError(500, "storage", again.error.message.slice(0, 160)); }
})().catch((e) => { widened = null; throw e; }));

async function fetchStored(path: string, waitMs = 0) { for (const t0 = Date.now(); ;) { const { data } = await (await userDb()).storage.from("nx-files").download(path); if (data || Date.now() - t0 >= waitMs) return data; await new Promise((r) => setTimeout(r, 3000)); } }
async function keep(me: Me, buf: Buffer, name: string, media: string): Promise<Att> {
  await openBucket(); const path = `${me.id}/${crypto.randomUUID()}`, { error } = await (await userDb()).storage.from("nx-files").upload(path, buf, { contentType: media });
  if (error) throw new HttpError(500, "storage", error.message.slice(0, 160)); return { path, name, media, size: buf.length };
}
/** The member's machine, set up, with this conversation's files in its folder. */
async function ready(me: Me, conv: string, files: Files) {
  canRun(me);
  const sb = await Sandbox.getOrCreate({ ...creds(), name: `nx-u-${me.id}`, timeout: 10 * 60_000, resources: { vcpus: 2 }, networkPolicy: { allow: HOSTS }, persistent: true, snapshotExpiration: 14 * 86_400_000, keepLastSnapshots: { count: 1, deleteEvicted: true }, tags: { app: "nexus" } }).catch(fail);
  if ((sb.expiresAt?.getTime() ?? 0) - Date.now() < 5 * 60_000) await sb.extendTimeout(5 * 60_000).catch(() => {}); // already at the plan's longest run: it goes on until then
  const home = sb.cwd, dir = `${home}/c/${conv}`, mark = `${dir}/.files.json`, envs = { HOME: home, PATH: `${home}/.vx/env/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin`, PYTHONPATH: `${home}/.vx`, MPLBACKEND: "Agg", PYTHONUNBUFFERED: "1", PIP_DISABLE_PIP_VERSION_CHECK: "1" };
  const sh = async (script: string, ms = 60_000) => { const r = await sb.runCommand({ cmd: "bash", args: ["-c", script], env: { ...envs, DIR: dir }, timeoutMs: ms }).catch(fail), out = await r.stdout(); if (r.exitCode) throw new HttpError(502, "sb_down", (await r.stderr()).trim().slice(-300)); return out; };
  const kit = (await sh(`mkdir -p "$DIR/.run" "$HOME/.vx"; touch "$DIR"; find "$HOME/c" -mindepth 1 -maxdepth 1 -type d -mtime +7 -exec rm -rf {} +; cat "$HOME/.vx/kit" 2>/dev/null || true`)).trim();
  if (kit !== KIT) { await sb.writeFiles([{ path: `${home}/.vx/vx.py`, content: Buffer.from(VX) }]).catch(fail); await sh(SETUP, 150_000); }
  const raw = await sb.readFileToBuffer({ path: mark }).catch(() => null); let have: Record<string, string> | null = null; try { have = raw ? JSON.parse(raw.toString()) : null; } catch { /* filled again below */ }
  const want = [...files.given.filter((f) => have?.[f.name] !== f.path), ...(have ? [] : files.made)], lost: string[] = [], now: Record<string, string> = { ...have };
  for (const f of want) { const d = await fetchStored(f.path, 45_000); if (!d) { lost.push(f.name); continue; } await sb.writeFiles([{ path: `${dir}/${f.name}`, content: Buffer.from(await d.arrayBuffer()) }]).catch(fail); now[f.name] = f.path; }
  if (want.length || !have) await sb.writeFiles([{ path: mark, content: Buffer.from(JSON.stringify(now)) }]).catch(fail);
  return { sb, dir, envs, sh, note: lost.length ? `Not in the workspace, because the upload has not finished or failed: ${lost.join(", ")}. Tell the user.\n` : "" };
}
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, Math.floor(n * 0.3))}\n… [${s.length - n} characters cut] …\n${s.slice(-Math.floor(n * 0.7))}` : s);
const WHY: Record<string, string> = { sb_setup: "The workspace is not set up on this server.", sb_denied: "The workspace is not enabled for this member; an admin can allow it.", sb_auth: "The server is not allowed to start a workspace. The owner has to check the project's Vercel settings (OIDC, Sandbox).", sb_quota: "The Vercel plan's workspace allowance is used up for now.", sb_down: "The workspace did not answer.", storage: "The file could not be saved." };

export async function benchRun(me: Me, conv: string, files: Files, name: string, input: Record<string, unknown>, o: { signal: AbortSignal; onOut(s: string): void; until: number }): Promise<BenchOut> {
  const bad = (text: string): BenchOut => ({ text, error: true });
  try {
    const w = await ready(me, conv, files), { sb, dir } = w;
    const local = (p: unknown) => { const s = String(p ?? "").trim().replace(`${dir}/`, "").replace(/^\.\//, ""); return s && !s.startsWith("/") && !s.split("/").includes("..") && !s.includes("\0") ? s : null; };
    if (name === "run_code") {
      const code = String(input.code ?? ""), py = input.language !== "bash"; if (!code.trim()) return bad("No code was given.");
      const id = crypto.randomUUID().slice(0, 8), file = `.run/${id}.${py ? "py" : "sh"}`, stamp = `.run/${id}.t`, limit = Math.max(15_000, Math.min(170_000, o.until - Date.now()));
      await sb.writeFiles([{ path: `${dir}/${file}`, content: Buffer.from(code) }]).catch(fail); await w.sh(`cd "$DIR" && touch ${stamp} && sleep 0.05`);
      const c = await sb.runCommand({ cmd: "timeout", args: ["-k", "2", String(Math.floor(limit / 1000)), py ? "python" : "bash", file], cwd: dir, env: w.envs, detached: true, timeoutMs: limit + 5000 }).catch(fail);
      let out = ""; // "timeout" passes the signal on to everything the script started (ffmpeg, for one), which killing the script alone would leave running
      const stop = () => { void c.kill("SIGTERM").catch(() => {}); setTimeout(() => void c.kill("SIGKILL").catch(() => {}), 4000).unref(); }; if (o.signal.aborted) stop(); o.signal.addEventListener("abort", stop);
      let exit: number | null = null; try { for await (const l of c.logs()) if (out.length < 100_000) { out += l.data; o.onOut(l.data); } exit = (await c.wait()).exitCode; } finally { o.signal.removeEventListener("abort", stop); }
      const made = (await w.sh(`cd "$DIR" && find . -type f -newer ${stamp} -not -path './.run/*' -not -name .files.json -printf '%P (%s bytes)\\n' | head -40`).catch(() => "")).trim();
      return { text: `${w.note}${cut(out.trim(), 20_000) || "(no output)"}\n[${exit === 0 ? "done" : exit === 124 || exit === 137 ? `stopped after ${Math.round(limit / 1000)} s: do less per call` : `failed, exit ${exit}`}]${made ? `\nNew or changed files:\n${made}` : ""}`, error: exit !== 0 };
    }
    if (name === "view") {
      const paths = (Array.isArray(input.paths) ? input.paths : [input.paths]).map(local).filter((p): p is string => !!p).slice(0, 4); if (!paths.length) return bad("Give file names from the workspace.");
      const id = `.run/${crypto.randomUUID().slice(0, 8)}`, q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
      const said = await w.sh(`cd "$DIR" && mkdir -p ${id} && python "$HOME/.vx/vx.py" view ${id} ${Number(input.from) || 0} ${Number(input.to) || 0} ${paths.map((p) => q(p.startsWith("-") ? `./${p}` : p)).join(" ")}`, 100_000);
      const r = JSON.parse(said.trim().split("\n").pop() ?? "{}") as { made: [string, string][]; notes: string[] }, shown: Block[] = [];
      for (const [f, about] of r.made) { const b = await sb.readFileToBuffer({ path: `${dir}/${f}` }); if (b) shown.push({ type: "text", text: about }, { type: "nx_file", bare: true, ...(await keep(me, b, about.slice(0, 100), "image/jpeg")) }); }
      return { text: `${w.note}${r.notes.join("\n")}`.trim() || r.made.map((m) => m[1]).join("\n"), error: !r.made.length, shown };
    }
    const p = local(input.path); if (!p) return bad("Give a file name from the workspace.");
    const size = Number((await w.sh(`cd "$DIR" && stat -c %s -- '${p.replace(/'/g, `'\\''`)}' 2>/dev/null || echo -1`)).trim());
    if (size < 0) return bad(`No file named ${p} in the workspace.`); if (!size) return bad(`${p} is empty.`); if (size > FILE_MAX) return bad(`${p} is ${(size / 1_048_576).toFixed(0)} MB; the limit is 50 MB. Make it smaller.`);
    const b = await sb.readFileToBuffer({ path: `${dir}/${p}` }); if (!b) return bad("The file could not be read.");
    const base = p.split("/").pop()!, want = (String(input.name ?? "").replace(/[\/\\\0-\x1f"<>|:*?]+/g, " ").replace(/^[. ]+/, "").trim() || base).slice(-100), ext = /\.[^.]*$/.exec(base)?.[0] ?? "", n = want.toLowerCase().endsWith(ext.toLowerCase()) ? want : `${want}${ext}`;
    const f = await keep(me, b, n, mediaOf(n)); await audit(me.id, "file", { name: n, size });
    return { text: `Sent. The user now sees ${n} in the chat, with a save button.`, files: [f] };
  } catch (e) { if (o.signal.aborted) return bad("Stopped."); const h = e instanceof HttpError ? e : null; if (!h) console.error("[app] bench", e instanceof Error ? e.message : e); return bad(`${WHY[h?.code ?? "sb_down"] ?? "The workspace did not answer."}${h?.detail ? ` (${h.detail})` : ""}`); }
}
