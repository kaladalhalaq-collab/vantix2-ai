"use client";
import { useEffect, useState } from "react";
import { Download, FileText, Film, Music, Share2 } from "lucide-react";
import { useT } from "./i18n";
import { ApiError } from "./api";
import { Sheet, Spin, useUi } from "./ui";
import { fileOf, linkOf, viewOf, type Att } from "./attach";

const kb = (n: number) => (n >= 1_048_576 ? `${(n / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
/** A file the assistant made: the picture or video itself, with the buttons that get it onto the phone. */
export default function Made({ a }: { a: Att }) {
  const { t } = useT(), { toast } = useUi(), pic = a.media.startsWith("image/"), vid = a.media.startsWith("video/"), snd = a.media.startsWith("audio/"), [src, setSrc] = useState<string | null>(null), [gone, setGone] = useState(false), [big, setBig] = useState(false), [busy, setBusy] = useState(""), [canShare, setCanShare] = useState(false);
  useEffect(() => { let on = true; if (pic || vid || snd) void (pic ? viewOf(a.path) : linkOf(a.path)).then((u) => { if (on) { if (u) setSrc(u); else setGone(true); } }, () => { if (on) setGone(true); }); return () => { on = false; }; }, [a.path, pic, vid, snd]);
  useEffect(() => { try { setCanShare(matchMedia("(pointer:coarse)").matches && !!navigator.canShare?.({ files: [new File(["x"], a.name, { type: a.media })] })); } catch { /* no sharing here */ } }, [a.name, a.media]);
  const save = async () => { setBusy("save"); try { const l = document.createElement("a"); l.href = await linkOf(a.path, a.name); l.download = a.name; l.rel = "noopener"; document.body.append(l); l.click(); l.remove(); } catch (e) { toast.err(e instanceof ApiError ? e : new ApiError("file")); } setBusy(""); };
  const share = async () => { setBusy("share"); try { await navigator.share({ files: [await fileOf(a)] }); } catch (e) { if ((e as Error).name !== "AbortError") toast.err(e instanceof ApiError ? e : new ApiError("file")); } setBusy(""); };
  const I = vid ? Film : snd ? Music : FileText;
  return (
    <figure className="max-w-[440px] overflow-hidden rounded-2xl border border-white/10 bg-white/[.04]">
      {gone ? <p className="p-4 text-[14px] text-muted">{t("الملف مش موجود.", "This file is gone.")}</p>
        : pic ? <button className="block min-h-[160px] w-full bg-black/40" aria-label={t("كبّر الصورة", "Enlarge the picture")} onClick={() => src && setBig(true)}>{src ? <img src={src} alt={a.name} className="mx-auto max-h-[62dvh] w-auto max-w-full" /> : <span className="grid h-40 place-items-center"><Spin /></span>}</button>
        : vid ? (src ? <video src={src} controls playsInline preload="metadata" className="max-h-[62dvh] w-full bg-black" /> : <span className="grid h-40 place-items-center"><Spin /></span>)
        : <div className="flex items-center gap-3 px-4 pt-4"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-glow/15 text-glow"><I size={21} /></span><span className="min-w-0"><span dir="auto" className="block truncate font-semibold">{a.name}</span><span dir="ltr" className="num text-[12.5px] text-muted">{kb(a.size)}</span></span></div>}
      {snd && src && <audio src={src} controls className="mt-3 w-full px-3" />}
      {!gone && <figcaption className="flex gap-2.5 p-3"><button className="btn-red flex-1" disabled={!!busy} onClick={() => void save()}>{busy === "save" ? <Spin size={16} /> : <Download size={17} />}{t("احفظ", "Save")}</button>{canShare && <button className="btn-soft flex-1" disabled={!!busy} onClick={() => void share()}>{busy === "share" ? <Spin size={16} /> : <Share2 size={17} />}{t("شارك", "Share")}</button>}</figcaption>}
      {pic && <Sheet open={big} onClose={() => setBig(false)} title={a.name}>{src && <img src={src} alt={a.name} className="mx-auto max-h-[76dvh] rounded-xl" />}</Sheet>}
    </figure>
  );
}
