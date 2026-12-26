"use client";
import { browserDb } from "./db";
import { ApiError } from "./api";
export type Att = { path: string; name: string; media: string; size: number };
type Ready = { blob: Blob; media: string };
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
  if (/\.(docx|xlsx|pptx|zip)$/i.test(f.name) || /zip|officedocument/.test(f.type)) return archive(f);
  if (f.size > 30 * MB) throw new ApiError("file_big");
  const b = new Uint8Array(await f.slice(0, TEXT_MAX * 3).arrayBuffer()); if (!TEXT_EXT.test(f.name) && !f.type.startsWith("text/") && !isText(b)) throw new ApiError("file_kind"); if (!isText(b)) throw new ApiError("file_kind");
  return text(new TextDecoder().decode(b));
}
export async function upload(f: File): Promise<Att> {
  const db = browserDb(), { data } = await db.auth.getUser(); if (!data.user) throw new ApiError("signin");
  const r = await prepare(f), path = `${data.user.id}/${crypto.randomUUID()}`, { error } = await db.storage.from("nx-files").upload(path, r.blob, { contentType: r.media });
  if (error) throw new ApiError(/fetch|network/i.test(error.message) ? "network" : "storage", /fetch|network/i.test(error.message) ? undefined : error.message.slice(0, 160));
  if (r.media.startsWith("image/")) views.set(path, URL.createObjectURL(r.blob));
  return { path, name: f.name || (r.media.startsWith("image/") ? "image.jpg" : "file"), media: r.media, size: r.blob.size };
}
/** Pictures already on the phone, so a sent one isn't downloaded again. */
const views = new Map<string, string>();
export async function viewOf(path: string): Promise<string | null> { const hit = views.get(path); if (hit) return hit; const { data } = await browserDb().storage.from("nx-files").download(path); if (!data) return null; const u = URL.createObjectURL(data); views.set(path, u); return u; }
