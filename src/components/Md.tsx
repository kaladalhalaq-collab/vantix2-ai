"use client";
import { memo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import { Check, Copy, Eye } from "lucide-react";
import { useT } from "./i18n";
import { buzz } from "./ui";
import { WrapButton } from "./wrap";
export async function copy(s: string) { try { await navigator.clipboard.writeText(s); buzz(); return true; } catch { return false; } }
function Code({ children }: { children?: React.ReactNode }) {
  const { t } = useT(), ref = useRef<HTMLPreElement>(null), [ok, setOk] = useState(false);
  const cls = ((children as { props?: { className?: string } })?.props?.className ?? "").match(/language-([\w+-]+)/)?.[1];
  return <div dir="ltr" className="overflow-hidden rounded-2xl border border-white/[.09] bg-[#0a0b0f]"><div className="flex h-10 items-center justify-between border-b border-white/[.07] ps-3.5 text-[12px] text-muted"><span className="font-mono">{cls ?? "text"}</span><span className="flex items-center"><WrapButton /><button className="flex h-10 items-center gap-1.5 px-3.5 font-semibold active:opacity-60" onClick={async () => { if (await copy(ref.current?.innerText ?? "")) { setOk(true); setTimeout(() => setOk(false), 1500); } }}>{ok ? <Check size={14} className="text-good" /> : <Copy size={14} />}{ok ? t("انتسخ", "Copied") : t("نسخ", "Copy")}</button></span></div><pre ref={ref} className="xscroll codebox p-3.5 text-left font-mono text-[13px] leading-[1.65]">{children}</pre></div>;
}
const kindOf = (u: string) => (/^https:\/\/[^?#]+\.(png|jpe?g|webp|gif|avif)([?#]|$)/i.test(u) ? "image" : /^https:\/\/[^?#]+\.(mp4|webm|mov)([?#]|$)/i.test(u) ? "video" : /^https:\/\/[^?#]+\.(mp3|wav|m4a|ogg)([?#]|$)/i.test(u) ? "audio" : null);
/** Media made by a connected service. It loads only when tapped: an address in a reply must not call out by itself. */
function Media({ url, name }: { url: string; name?: string }) {
  const { t } = useT(), [on, setOn] = useState(false), k = kindOf(url) ?? "image";
  if (!on) return <button className="my-1.5 flex min-h-[46px] items-center gap-2 rounded-2xl border border-white/10 bg-white/[.05] px-4 text-[14px] font-semibold active:scale-[.98]" onClick={() => setOn(true)}><Eye size={17} className="text-glow" />{k === "video" ? t("شغّل الفيديو", "Play video") : k === "audio" ? t("شغّل الصوت", "Play audio") : t("اعرض الصورة", "Show image")}</button>;
  return k === "video" ? <video src={url} controls autoPlay playsInline className="my-1.5 max-h-[70dvh] w-full rounded-2xl bg-black" /> : k === "audio" ? <audio src={url} controls autoPlay className="my-1.5 w-full" /> : <img src={url} alt={name ?? ""} referrerPolicy="no-referrer" className="my-1.5 max-h-[70dvh] max-w-full rounded-2xl" />;
}
const Md = memo(function Md({ text }: { text: string }) {
  return <div className="md min-w-0 break-words text-[15.5px] leading-[1.8]"><ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[[rehypeHighlight, { detect: false, ignoreMissing: true }]]} components={{ pre: Code, a: ({ href, children }) => <><a href={href} target="_blank" rel="noopener noreferrer nofollow">{children}</a>{href && kindOf(href) && <Media url={href} />}</>, img: ({ src, alt }) => (typeof src === "string" && /^https:/.test(src) ? <Media url={src} name={alt} /> : <span>[{alt}]</span>), p: (p) => <p dir="auto">{p.children}</p>, li: (p) => <li dir="auto">{p.children}</li>, h1: (p) => <h1 dir="auto">{p.children}</h1>, h2: (p) => <h2 dir="auto">{p.children}</h2>, h3: (p) => <h3 dir="auto">{p.children}</h3> }}>{text}</ReactMarkdown></div>;
});
export default Md;
