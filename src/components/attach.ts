"use client";
import { browserDb } from "./db";
import { api, ApiError } from "./api";
import { FILE_MAX, mediaOf, type Att } from "@/lib/files";
export type { Att };
type Ready = { blob: Blob; media: string; /** the text of a document, kept beside the document itself */ also?: boolean };
const MB = 1_048_576, TEXT_MAX = 900_000, SIDE = 2000;
const TEXT_EXT = /\.(md|mdx|txt|csv|tsv|json|jsonc|tsx?|jsx?|mjs|cjs|vue|svelte|astro|s?css|less|html?|xml|svg|py|ipynb|sql|ya?ml|toml|ini|env\.example|go|rs|java|kt|swift|dart|c|h|cc|cpp|hpp|cs|php|rb|lua|r|pine|mq[45]|mqh|sh|bat|ps1|log|srt|gitignore|dockerfile|prisma|graphql)$/i;
const isText = (b: Uint8Array) => !b.subarray(0, 8000).includes(0);
const text = (s: string): Ready => ({ blob: new Blob([s.length > TEXT_MAX ? `${s.slice(0, TEXT_MAX)}\n[the rest of the file was cut]` : s], { type: "text/plain" }), media: "text/plain" });
const plain = (x: string) => x.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&amp;/g, "&");

/** Phone photos are far larger than a model needs: turned upright, brought to 2000 px and saved as JPEG. */
async function image(f: File): Promise<Ready> {
  const url = URL.createObjectURL(f), el = new Image(); el.src = url;
  try {
    try { await el.decode(); } catch { throw new ApiError("img_bad"); }
    const w = el.naturalWidth, h = el.naturalHeight, k = Math.min(1, SIDE / Math.max(w, h)); if (!w || !h) throw new ApiError("img_bad");
    if (/^image\/(png|jpeg|webp|gif)$/.test(f.type) && k === 1 && f.size <= 3 * MB) return { blob: f, media: f.type };
    const c = document.createElement("canvas"); c.width = Math.round(w * k); c.height = Math.round(h * k); const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(el, 0, 0, c.width, c.height);
    const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.87)); if (!b) throw new ApiError("img_bad"); return { blob: b, media: "image/jpeg" };
  } finally { URL.revokeObjectURL(url); }
}
/** Word, Excel, PowerPoint and ZIP are archives: their text is taken out here, on the phone. */
async function archive(f: File): Promise<Ready> {
  if (f.size > 25 * MB) throw new ApiError("file_big");
  const { unzipSync, strFromU8 } = await import("fflate"), raw = new Uint8Array(await f.arrayBuffer()), office = /\.(docx|xlsx|pptx)$/i.exec(f.name)?.[1].toLowerCase(); let sum = 0;
  const want = (n: string) => office === "docx" ? /^word\/(document|footnotes)\.xml$/.test(n) : office === "xlsx" ? /^xl\/(sharedStrings|workbook)\.xml$|^xl\/worksheets\/sheet\d+\.xml$/.test(n) : office === "pptx" ? /^ppt\/slides\/slide\d+\.xml$/.test(n) : !n.endsWith("/") && !/(^|\/)(node_modules|\.git|\.next|dist|build|__MACOSX)\//.test(n) && !/(^|\/)\.env/.test(n);
  let z: Record<string, Uint8Array>; const all: string[] = [];
  try { z = unzipSync(raw, { filter: (e) => { if (!e.name.endsWith("/")) all.push(e.name); if (!want(e.name) || (!office && e.originalSize > 400_000)) return false; sum += e.originalSize; return sum < 60 * MB; } }); } catch { throw new ApiError("file_kind"); }
  const get = (n: string) => (z[n] ? strFromU8(z[n]) : ""), num = (n: string) => Number(/(\d+)\.xml$/.exec(n)?.[1] ?? 0), keys = Object.keys(z).sort((a, b) => num(a) - num(b) || a.localeCompare(b));
  if (office === "docx") return text(plain(keys.map(get).join("\n").replace(/<w:tab\/>/g, "\t").replace(/<w:br[^>]*>/g, "\n").replace(/<\/w:p>/g, "\n")));
  if (office === "pptx") return text(keys.map((k, i) => `Slide ${i + 1}\n${plain(get(k).replace(/<\/a:p>/g, "\n"))}`).join("\n\n"));
  if (office === "xlsx") {
    const shared = [...get("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => plain(m[1])), names = [...get("xl/workbook.xml").matchAll(/<sheet [^>]*name="([^"]*)"/g)].map((m) => plain(m[1]));
    const col = (r: string) => [...r.replace(/\d+/g, "")].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1, cell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
    return text(keys.filter((k) => k.includes("worksheets")).map((k, i) => `Sheet: ${names[i] ?? i + 1}\n${[...get(k).matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map((r) => { const out: string[] = []; for (const c of r[1].matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) { const at = col(/r="([A-Z]+\d+)"/.exec(c[1])?.[1] ?? "A1"), v = /<v>([\s\S]*?)<\/v>/.exec(c[2] ?? "")?.[1] ?? /<is>([\s\S]*?)<\/is>/.exec(c[2] ?? "")?.[1] ?? ""; if (at < 200) out[at] = /t="s"/.test(c[1]) ? shared[Number(v)] ?? "" : plain(v); } return Array.from(out, (x) => cell(x ?? "")).join(","); }).join("\n")}`).join("\n\n"));
  }
  const files = keys.filter((k) => isText(z[k]));
  return text(`ZIP with ${all.length} files:\n${all.slice(0, 400).join("\n")}\n\n${files.map((k) => `=== ${k} ===\n${get(k)}`).join("\n\n")}`);
}
export async function prepare(f: File): Promise<Ready> {
  if (f.type.startsWith("image/") && f.type !== "image/svg+xml" || /\.(heic|heif|jpe?g|png|webp|gif|bmp|avif)$/i.test(f.name)) return image(f);
  if (f.type === "application/pdf" || /\.pdf$/i.test(f.name)) { if (f.size > 20 * MB) throw new ApiError("file_big"); return { blob: f, media: "application/pdf" }; }
  if (/\.(docx|xlsx|pptx|zip)$/i.test(f.name) || /zip|officedocument/.test(f.type)) return { ...await archive(f), also: true };
  if (f.size > 30 * MB) throw new ApiError("file_big");
  const b = new Uint8Array(await f.slice(0, TEXT_MAX * 3).arrayBuffer()); if (!TEXT_EXT.test(f.name) && !f.type.startsWith("text/") && !isText(b)) throw new ApiError("file_kind"); if (!isText(b)) throw new ApiError("file_kind");
  return { ...text(new TextDecoder().decode(b)), also: f.size > TEXT_MAX }; // a long table is cut for reading; the whole of it goes to the workspace
}
const isVideo = (f: File) => f.type.startsWith("video/") || /\.(mp4|mov|m4v|webm|mkv|3gp|avi)$/i.test(f.name);
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}${s < 60 ? `.${Math.floor(s * 10) % 10}` : ""}`;
const once = (el: HTMLVideoElement, ev: string, ms: number) => new Promise<void>((ok, no) => { const end = (e?: Event) => { clearTimeout(t); el.removeEventListener(ev, end); el.removeEventListener("error", bad); if (e) ok(); else no(new ApiError("vid_bad")); }, bad = () => end(), t = setTimeout(() => end(), ms); el.addEventListener(ev, end); el.addEventListener("error", bad); });
/** A video as the model sees it: frames from start to end, nine to a picture, each marked with its time. Made on the phone, so it works on a slow connection and for a video too large to upload. */
async function frames(f: File): Promise<{ poster: Blob; sheets: Blob[]; secs: number; wh: string }> {
  const url = URL.createObjectURL(f), v = document.createElement("video"); v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = url;
  try {
    v.load(); if (v.readyState < 2) await once(v, "loadeddata", 20_000);
    if (!Number.isFinite(v.duration)) { const w = once(v, "durationchange", 8000); v.currentTime = 1e7; await w.catch(() => {}); } // recorded in a browser: the length is only known at the end
    const secs = v.duration, W = v.videoWidth, H = v.videoHeight; if (!W || !H || !Number.isFinite(secs) || secs <= 0) throw new ApiError("vid_bad");
    const n = Math.min(36, Math.max(6, Math.round(secs * 1.2))), k = Math.min(1, 512 / Math.max(W, H)), w = Math.round(W * k), h = Math.round(H * k), sheets: Blob[] = []; let poster: Blob | null = null;
    const jpg = (c: HTMLCanvasElement) => new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new ApiError("vid_bad"))), "image/jpeg", 0.8));
    for (let s = 0; s < n; s += 9) {
      const m = Math.min(9, n - s), cols = Math.min(3, m), c = document.createElement("canvas"); c.width = cols * w; c.height = Math.ceil(m / cols) * h; const g = c.getContext("2d")!; g.font = "bold 20px sans-serif"; g.textBaseline = "top";
      for (let i = 0; i < m; i++) {
        const at = secs * (s + i + 0.5) / n, x = (i % cols) * w, y = Math.floor(i / cols) * h, seen = once(v, "seeked", 12_000); v.currentTime = at; await seen; g.drawImage(v, x, y, w, h);
        if (!poster) { const p = document.createElement("canvas"); p.width = w; p.height = h; p.getContext("2d")!.drawImage(v, 0, 0, w, h); poster = await jpg(p); }
        const lab = clock(at); g.fillStyle = "#000"; g.fillRect(x, y, g.measureText(lab).width + 14, 28); g.fillStyle = "#fff"; g.fillText(lab, x + 7, y + 5);
      }
      sheets.push(await jpg(c));
    }
    return { poster: poster!, sheets, secs: Math.round(secs * 10) / 10, wh: `${W}x${H}` };
  } finally { v.removeAttribute("src"); v.load(); URL.revokeObjectURL(url); }
}
let wide: Promise<unknown> | null = null;
/** The bucket takes videos and documents once the server has widened it; asked for once per visit. */
const widen = () => (wide ??= api("/api/files", { method: "POST" }).catch((e) => { wide = null; throw e; }));

/** Originals still on their way up, by path. The upload goes on while the message is written or already being answered. */
const going = new Map<string, number>(), watchers = new Set<() => void>(); let version = 0;
const tick = () => { version++; watchers.forEach((w) => w()); };
export const uploads = { subscribe: (w: () => void) => { watchers.add(w); return () => { watchers.delete(w); }; }, version: () => version, of: (path?: string) => (path ? going.get(path) : undefined) };
async function put(path: string, blob: Blob, media: string) {
  const db = browserDb(), { data } = await db.auth.getSession(), token = data.session?.access_token; if (!token) throw new ApiError("signin");
  going.set(path, 0); tick();
  try {
    await new Promise<void>((ok, no) => {
      const x = new XMLHttpRequest(); x.open("POST", `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/nx-files/${path}`); x.setRequestHeader("Authorization", `Bearer ${token}`); x.setRequestHeader("apikey", process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!); x.setRequestHeader("Content-Type", media); x.setRequestHeader("x-upsert", "false");
      x.upload.onprogress = (e) => { const p = e.lengthComputable ? Math.min(99, Math.floor(e.loaded / e.total * 100)) : 0; if (p !== going.get(path)) { going.set(path, p); tick(); } };
      x.onload = () => { if (x.status < 300) return ok(); let m = ""; try { m = String(JSON.parse(x.responseText).message ?? ""); } catch { /* not JSON */ } no(new ApiError(x.status === 413 || /maximum|too large/i.test(m) ? "file_big" : "storage", m.slice(0, 160) || undefined)); };
      x.onerror = () => no(new ApiError("network")); x.send(blob);
    });
  } finally { going.delete(path); tick(); }
}
const clean = (m: string, name: string) => (/^[\w.+-]+\/[\w.+-]+$/.test(m) ? m : mediaOf(name));

/** Puts a file in the member's private folder. The part the model reads goes first; `onLate` hears if the original then fails. */
export async function upload(f: File, onLate: (e: ApiError) => void = () => {}): Promise<Att> {
  const db = browserDb(), { data } = await db.auth.getUser(); if (!data.user) throw new ApiError("signin");
  const at = () => `${data.user!.id}/${crypto.randomUUID()}`, name = f.name || (f.type.startsWith("image/") ? "image.jpg" : "file");
  const small = async (blob: Blob, media: string) => { const path = at(), { error } = await db.storage.from("nx-files").upload(path, blob, { contentType: media }); if (error) throw new ApiError(/fetch|network/i.test(error.message) ? "network" : "storage", /fetch|network/i.test(error.message) ? undefined : error.message.slice(0, 160)); if (media.startsWith("image/")) views.set(path, URL.createObjectURL(blob)); return path; };
  const original = async () => { await widen(); const path = at(), media = clean(f.type, name); void put(path, f, media).catch((e) => onLate(e instanceof ApiError ? e : new ApiError("storage"))); return { path, media, size: f.size }; };
  if (isVideo(f)) {
    const v = await frames(f).catch(() => null), fits = f.size <= FILE_MAX; if (!v && !fits) throw new ApiError("vid_bad");
    const media = f.type.startsWith("video/") ? clean(f.type, name) : "video/mp4", poster = v && await small(v.poster, "image/jpeg"), sheets: string[] = []; for (const s of v?.sheets ?? []) sheets.push(await small(s, "image/jpeg"));
    const src = fits ? await original() : undefined;
    return { path: poster ?? src!.path, name, media, size: f.size, src, ...(v ? { sheets, secs: v.secs, wh: v.wh } : {}) };
  }
  let r: Ready;
  try { r = await prepare(f); }
  catch (e) { // sound and other files the page can't read itself: the workspace can
    if (!(e instanceof ApiError) || e.code !== "file_kind") throw e; if (f.size > FILE_MAX) throw new ApiError("file_big"); if (!f.size) throw e;
    const src = await original(); return { path: src.path, name, media: src.media === "text/plain" ? "application/octet-stream" : src.media, size: f.size, src };
  }
  const path = await small(r.blob, r.media);
  return { path, name, media: r.media, size: r.blob.size, ...(r.also && f.size <= FILE_MAX ? { src: await original().catch(() => undefined) } : {}) };
}
/** A link that plays or saves a stored file; valid for an hour. */
export async function linkOf(path: string, save?: string): Promise<string> { const { data } = await browserDb().storage.from("nx-files").createSignedUrl(path, 3600, save ? { download: save } : undefined); if (!data) throw new ApiError("file"); return data.signedUrl; }
/** The file itself, for the phone's own share and save sheet. */
export async function fileOf(a: Att): Promise<File> { const { data } = await browserDb().storage.from("nx-files").download(a.path); if (!data) throw new ApiError("file"); return new File([data], a.name, { type: a.media }); }
/** Pictures already on the phone, so a sent one isn't downloaded again. */
const views = new Map<string, string>();
export async function viewOf(path: string): Promise<string | null> { const hit = views.get(path); if (hit) return hit; const { data } = await browserDb().storage.from("nx-files").download(path); if (!data) return null; const u = URL.createObjectURL(data); views.set(path, u); return u; }
