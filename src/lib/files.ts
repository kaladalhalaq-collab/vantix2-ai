import type { Block } from "./ai/types";
/** A file in a conversation. `path` is what is shown (for a video, its first frame; for a document, its text); `src` is the file as it was, for the workspace. Pure, shared by the page and the server, covered by tests. */
export type Att = { path: string; name: string; media: string; size: number; src?: { path: string; media: string; size: number }; /** a video's frames, several to a picture */ sheets?: string[]; secs?: number; wh?: string };
export const FILE_MAX = 50 * 1_048_576;

const TYPES: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", svg: "image/svg+xml", mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm", mp3: "audio/mpeg", m4a: "audio/mp4", ogg: "audio/ogg", wav: "audio/wav", pdf: "application/pdf", txt: "text/plain", md: "text/plain", csv: "text/csv", json: "application/json", html: "text/html", zip: "application/zip", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation" };
export const extOf = (n: string) => /\.([a-z0-9]{1,8})$/i.exec(n)?.[1].toLowerCase() ?? "";
export const mediaOf = (n: string) => TYPES[extOf(n)] ?? "application/octet-stream";

/** What the page sent about a file, kept only when every stored path is in the member's own folder. */
export function cleanAtt(v: unknown, user: string): Block | null {
  const x = (v && typeof v === "object" ? v : {}) as Record<string, unknown>, mine = (p: unknown): p is string => typeof p === "string" && p.length < 200 && p.startsWith(`${user}/`) && !p.includes("..");
  if (!mine(x.path)) return null;
  const s = (x.src && typeof x.src === "object" ? x.src : null) as Record<string, unknown> | null, sheets = Array.isArray(x.sheets) ? x.sheets.filter(mine).slice(0, 6) : [];
  return { type: "nx_file", path: x.path, name: String(x.name ?? "file").slice(0, 120), media: String(x.media ?? "").slice(0, 100), size: Number(x.size) || 0, ...(s && mine(s.path) ? { src: { path: s.path, media: String(s.media ?? "").slice(0, 100), size: Number(s.size) || 0 } } : {}), ...(sheets.length ? { sheets } : {}), ...(Number(x.secs) > 0 ? { secs: Math.round(Number(x.secs) * 10) / 10 } : {}), ...(typeof x.wh === "string" && /^\d{1,5}x\d{1,5}$/.test(x.wh) ? { wh: x.wh } : {}) };
}
/** Every place a stored file may be kept, for deleting a conversation. */
export const pathsOf = (b: Block): string[] => [...(b.type === "nx_file" ? [b.path as string, (b.src as Att["src"])?.path, ...((b.sheets as string[]) ?? [])] : []), ...(Array.isArray(b.content) ? (b.content as Block[]).flatMap(pathsOf) : [])].filter((p): p is string => !!p);

/** A name that is easy to write in code: no spaces, quotes or slashes. Letters of any language stay. */
export const safeName = (n: string) => n.normalize("NFC").replace(/[^\p{L}\p{N}\p{M}._-]+/gu, "_").replace(/^[._]+/, "").slice(-80) || "file";
type Row = { role: string; content: Block[]; meta?: { tools?: Record<string, { files?: Att[] }> } };
/** The name each file has in the workspace. Depends only on the order of the messages, so it is the same on every request. */
export function workFiles(rows: Row[]) {
  const names = new Map<string, string>(), used = new Set<string>(), given: { name: string; path: string }[] = [], made = new Map<string, string>();
  for (const r of rows) {
    if (r.role === "user") for (const b of r.content) {
      if (b.type !== "nx_file" || names.has(String(b.path))) continue;
      const src = b.src as Att["src"]; let n = safeName(String(b.name));
      if (!src && String(b.media).startsWith("video/")) continue; // only its frames were kept
      if (!src && b.media === "text/plain" && /^(docx|xlsx|pptx|zip)$/.test(extOf(n))) n += ".txt";
      if (!src && b.media === "image/jpeg" && !/^jpe?g$/.test(extOf(n))) n = `${n.replace(/\.[^.]*$/, "")}.jpg`;
      const e = /\.[^.]*$/.exec(n)?.[0] ?? "", stem = n.slice(0, n.length - e.length); for (let i = 2; used.has(n.toLowerCase()); i++) n = `${stem}-${i}${e}`;
      used.add(n.toLowerCase()); names.set(String(b.path), n); given.push({ name: n, path: src?.path ?? String(b.path) });
    }
    for (const t of Object.values(r.meta?.tools ?? {})) for (const f of t.files ?? []) made.set(safeName(f.name), f.path);
  }
  return { names, given, made: [...made].filter(([n]) => !used.has(n.toLowerCase())).map(([name, path]) => ({ name, path })) };
}
