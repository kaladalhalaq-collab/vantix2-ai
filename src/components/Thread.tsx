"use client";
import { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AlertTriangle, ArrowUp, Check, ChevronDown, Circle, CircleDot, Copy, FilePlus2, FileSearch, Eye, FileText, FolderTree, Globe, Send, Wand2, ImageIcon, ListChecks, Mic, Camera, Paperclip, Pencil, Play, Plug, RefreshCw, Search, Square, Terminal, Trash2, X } from "lucide-react";
import { api, ApiError, stream } from "./api";
import { errText, plainModel, useT } from "./i18n";
import { buzz, Empty, Problem, Rows, Sheet, Spin, useUi } from "./ui";
import Md, { copy } from "./Md";
import Diff, { counts } from "./Diff";
import { linkOf, upload, uploads, viewOf, type Att } from "./attach";
import Made from "./Files";
import { NotifyCard } from "./Notify";
import { WrapButton } from "./wrap";
import type { ClientEvent, Conversation, Message, ToolState } from "@/lib/engine";
import type { Block } from "@/lib/ai/types";

/** Dollars, short: under a cent is said in words rather than shown as $0.00. */
const money = (n: number, ar: boolean) => n < 0.01 ? (ar ? "أقل من سنت" : "under 1 cent") : `$${n.toFixed(2)}`;
type Call = { id: string; name: string; input: Record<string, unknown> };
type Live = { text: string; thinking: string; tools: { id: string; name: string }[]; /** followed from the saved messages, not from an open stream */ away?: boolean };
export { browserDb } from "./db";
/** An attachment as people know it: the picture itself, the video's first frame, or the file's name. */
function FileChip({ a, drop }: { a: Att; drop?(): void }) {
  const { t } = useT(), vid = a.media.startsWith("video/"), pic = a.media.startsWith("image/") || (vid && !!a.sheets?.length), [src, setSrc] = useState<string | null>(null), [big, setBig] = useState(false), [play, setPlay] = useState<string | null>(null);
  useSyncExternalStore(uploads.subscribe, uploads.version, () => 0); const pct = uploads.of(a.src?.path);
  useEffect(() => { let on = true; if (pic) void viewOf(a.path).then((u) => { if (on) setSrc(u); }, () => {}); return () => { on = false; }; }, [a.path, pic]);
  const show = () => { if (!src) return; setBig(true); if (vid && a.src && pct === undefined && !play) void linkOf(a.src.path).then(setPlay, () => {}); };
  const x = drop && <button className={`grid place-items-center ${pic ? "absolute -end-1 -top-1 h-8 w-8" : "h-11 w-9"}`} aria-label={t("شيل الملف", "Remove file")} onClick={drop}><span className={pic ? "grid h-6 w-6 place-items-center rounded-full bg-black/80 text-white" : ""}><X size={14} /></span></button>;
  if (pic) return <span className="relative inline-block shrink-0"><button className={`relative block overflow-hidden rounded-xl bg-black/30 ${drop ? "h-16 w-16" : "h-36 w-36"}`} aria-label={a.name} onClick={show}>{src && <img src={src} alt={a.name} className="h-full w-full object-cover" />}{(vid || pct !== undefined) && <span className="absolute inset-0 grid place-items-center bg-black/35">{pct !== undefined ? <span dir="ltr" className="num text-[13px] font-bold text-white">{pct}%</span> : <Play size={drop ? 18 : 30} className="text-white" fill="currentColor" />}</span>}</button>{x}<Sheet open={big} onClose={() => setBig(false)} title={a.name}>{play ? <video src={play} controls autoPlay playsInline className="mx-auto max-h-[70dvh] w-full rounded-xl bg-black" /> : src && <img src={src} alt={a.name} className="mx-auto max-h-[70dvh] rounded-xl" />}</Sheet></span>;
  return <span className={`flex h-11 max-w-full shrink-0 items-center gap-2 rounded-xl text-[13px] ${drop ? "bg-white/[.07] ps-3" : "bg-black/25 px-3"}`}><FileText size={15} className="shrink-0" /><span className="max-w-[170px] truncate">{a.name}</span>{pct !== undefined && <span dir="ltr" className="num text-muted">{pct}%</span>}{x}</span>;
}
/** An answer that quotes the web arrives in pieces: joined back into running text, with its sources. */
type Piece = { text: string; links: { url: string; title: string }[] } | { block: Block };
const pieces = (c: Block[]): Piece[] => { const out: Piece[] = []; for (const b of c) { if (b.type !== "text") { out.push({ block: b }); continue; } let p = out[out.length - 1]; if (!p || "block" in p) out.push(p = { text: "", links: [] }); p.text += String(b.text); for (const l of (b.citations as { url?: string; title?: string }[] | null) ?? []) if (l.url && /^https?:/.test(l.url) && !p.links.some((x) => x.url === l.url)) p.links.push({ url: l.url, title: l.title || l.url }); } return out; };
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };
const Links = ({ l }: { l: { url: string; title: string }[] }) => <div className="flex flex-wrap gap-2">{l.slice(0, 8).map((x) => <a key={x.url} href={x.url} target="_blank" rel="noopener noreferrer" title={x.title} className="flex min-h-[36px] items-center gap-1.5 rounded-full bg-white/[.07] px-3 text-[12.5px] text-[#c4c8d1]"><Globe size={13} className="shrink-0 text-muted" /><span dir="ltr" className="max-w-[180px] truncate">{host(x.url)}</span></a>)}</div>;
const textOf = (b: Block[]) => pieces(b).flatMap((p) => ("block" in p ? [] : [p.text.trim()])).filter(Boolean).join("\n\n");
const ICON: Record<string, typeof Play> = { update_plan: ListChecks, list_files: FolderTree, read_file: FileText, search: FileSearch, write_file: FilePlus2, edit_file: Pencil, delete_file: Trash2, run_command: Terminal, connector_tools: Plug, use_connector: Plug, run_code: Wand2, view: Eye, send_file: Send };

function Plan({ steps }: { steps: { title: string; status: string }[] }) { return <ul className="card divide-y divide-white/[.06] px-4">{steps.map((s, i) => <li key={i} className="flex min-h-[44px] items-center gap-3 py-2 text-[14.5px]">{s.status === "done" ? <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-good text-[#04130b]"><Check size={13} strokeWidth={3} /></span> : s.status === "doing" ? <CircleDot size={20} className="shrink-0 text-glow" /> : <Circle size={20} className="shrink-0 text-white/25" />}<span dir="auto" className={s.status === "done" ? "text-[#c4c8d1]" : s.status === "todo" ? "text-muted" : "font-semibold"}>{s.title}</span></li>)}</ul>; }
const ToolCard = memo(function ToolCard({ call, state, out, pending, always, decide, running }: { call: Call; state?: ToolState; out?: string; pending: boolean; always?: boolean; decide?(v: "yes" | "no" | "always"): void; running: boolean }) {
  const { t } = useT(), [open, setOpen] = useState(false), I = ICON[call.name] ?? Play, link = call.name === "use_connector" || call.name === "connector_tools", target = String(link ? `${call.input.connector ?? ""}${call.input.tool ? ` / ${call.input.tool}` : ""}` : call.input.command ?? (call.name === "run_code" ? call.input.reason : call.name === "view" ? [call.input.paths].flat().join("، ") : call.name === "send_file" ? call.input.name ?? call.input.path : null) ?? call.input.path ?? call.input.query ?? call.input.folder ?? "");
  const label: Record<string, string> = { list_files: t("بيتصفح الملفات", "Listing files"), read_file: t("بيقرأ", "Reading"), search: t("بيبحث", "Searching"), write_file: t("كتب", "Wrote"), edit_file: t("عدّل", "Edited"), delete_file: t("حذف", "Delete"), run_command: t("أمر", "Command"), connector_tools: t("بيتعرّف على", "Looking up"), use_connector: t("خدمة", "Service"), run_code: t("بيشتغل على", "Working on"), view: t("بيتفرّج على", "Looking at"), send_file: t("بعت", "Sent") }, plain = call.name === "run_code" || call.name === "view" || call.name === "send_file";
  const ch = state?.change, n = useMemo(() => (ch && !("big" in ch) ? counts(ch.before, ch.after) : null), [ch]), body = out ?? state?.text;
  useEffect(() => { if (pending) setOpen(true); }, [pending]);
  return (
    <div className={`overflow-hidden rounded-2xl border ${pending ? "border-warn/60 bg-warn/[.06]" : "border-white/[.08] bg-white/[.03]"}`}>
      <button className="flex min-h-[46px] w-full items-center gap-2.5 px-3.5 py-2 text-start" aria-expanded={open} onClick={() => setOpen(!open)}>
        {running ? <Spin size={16} /> : state?.ok === false ? <AlertTriangle size={16} className="shrink-0 text-warn" /> : <I size={16} className={`shrink-0 ${state ? "text-good" : "text-muted"}`} />}
        <span className="shrink-0 text-[13.5px] font-semibold">{label[call.name] ?? call.name}</span><span dir={plain ? "auto" : "ltr"} className={`min-w-0 flex-1 truncate text-start text-muted ${plain ? "text-[13.5px]" : "font-mono text-[12.5px]"}`}>{target}</span>
        {n && <span dir="ltr" className="shrink-0 font-mono text-[12px]"><span className="text-good">+{n.add}</span> <span className="text-glow">−{n.del}</span></span>}<ChevronDown size={15} className={`shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <div className="border-t border-white/[.07]">
        {body && !(ch && !("big" in ch)) && <div className="float-end"><WrapButton /></div>}
        {call.name === "run_command" && <pre dir="ltr" className="xscroll codebox px-3.5 pt-3 text-left font-mono text-[13px]">$ {target}</pre>}
        {pending && (call.name === "run_command" || link) && !!call.input.reason && <p dir="auto" className="px-3.5 pt-2 text-[14px] text-[#c4c8d1]">{String(call.input.reason)}</p>}
        {call.name === "run_code" && <pre dir="ltr" className="scrolly xscroll codebox max-h-64 px-3.5 pt-3 text-left font-mono text-[12.5px]">{String(call.input.code ?? "").slice(0, 12_000)}</pre>}
        {call.name === "use_connector" && <pre dir="ltr" className="scrolly xscroll codebox max-h-64 px-3.5 pt-3 text-left font-mono text-[12.5px]">{JSON.stringify(call.input.input ?? {}, null, 2).slice(0, 8000)}</pre>}
        {pending && call.name === "write_file" && <pre dir="ltr" className="scrolly xscroll codebox max-h-64 p-3.5 text-left font-mono text-[12.5px]">{String(call.input.content ?? "").slice(0, 8000)}</pre>}
        {pending && call.name === "edit_file" && <Diff before={String(call.input.old_text ?? "")} after={String(call.input.new_text ?? "")} />}
        {ch && !("big" in ch) ? <div className="scrolly max-h-80 overflow-y-auto"><Diff before={ch.before} after={ch.after} /></div> : body && !(pending && !out) && <pre dir="ltr" className="scrolly xscroll codebox max-h-72 clear-both p-3.5 text-left font-mono text-[12.5px] leading-[1.6] text-[#b9bec9]">{body.slice(-12_000)}</pre>}
      </div>}
      {pending && decide && <div className="grid grid-cols-2 gap-2.5 p-3"><button className="btn-soft" onClick={() => decide("no")}>{t("ارفض", "Decline")}</button><button className="btn-red" onClick={() => decide("yes")}>{t("وافق", "Approve")}</button>{always && <button className="col-span-2 min-h-[44px] text-[14px] font-semibold text-[#c4c8d1]" onClick={() => decide("always")}>{t("وافق دايماً على هالأداة", "Always allow this tool")}</button>}</div>}
    </div>
  );
});
function Thinking({ text, live }: { text: string; live?: boolean }) { const { t } = useT(), [open, setOpen] = useState(false); return <div><button className="flex min-h-[36px] items-center gap-2 text-[13px] font-semibold text-muted" aria-expanded={open} onClick={() => setOpen(!open)}>{live ? <Spin size={14} /> : <ChevronDown size={14} className={open ? "rotate-180" : ""} />}{live ? t("بيفكّر", "Thinking") : t("كيف فكّر", "Reasoning")}</button>{open && <p dir="auto" className="whitespace-pre-wrap border-s-2 border-white/10 ps-3 text-[13.5px] leading-7 text-muted">{text}</p>}</div>; }

export default function Thread({ conversation, onConversation, project, hint, onChanged, initial }: { conversation: Conversation | null; onConversation?(c: Partial<Conversation>): void; project?: string; hint: React.ReactNode; onChanged?(): void; initial?: string }) {
  const { ar, t } = useT(), { toast } = useUi(), id = conversation?.id ?? null;
  const [msgs, setMsgs] = useState<Message[] | null>(null), [loadErr, setLoadErr] = useState<ApiError | null>(null), [live, setLive] = useState<Live | null>(null), [outs, setOuts] = useState<Record<string, string>>({}), [err, setErr] = useState<{ code: string; detail?: string } | null>(null), [note, setNote] = useState(""), [held, setHeld] = useState<{ spent: number; limit: number; next: number } | null>(null);
  const [text, setText] = useState(""), [atts, setAtts] = useState<Att[]>([]), [up, setUp] = useState(0), [edit, setEdit] = useState<string | null>(null), [choice, setChoice] = useState<Record<string, string>>({});
  const abort = useRef<AbortController | null>(null), end = useRef<HTMLDivElement>(null), box = useRef<HTMLDivElement>(null), stick = useRef(true), area = useRef<HTMLTextAreaElement>(null), file = useRef<HTMLInputElement>(null), sent = useRef(false), poll = useRef(0), hid = useRef(0);
  const [menu, setMenu] = useState(false), cam = useRef<HTMLInputElement>(null), pics = useRef<HTMLInputElement>(null), [drag, setDrag] = useState(false);
  const cur = useRef(id), typed = useRef(""); cur.current = id; typed.current = edit ? "" : text; const changed = useRef(onChanged), named = useRef(onConversation); changed.current = onChanged; named.current = onConversation;
  /** Reads the saved state. While the server is still working on it, keeps reading until it is done. */
  const load = useCallback(async () => {
    if (!id) return; clearTimeout(poll.current);
    try {
      const r = await api<{ conversation: Conversation & { busy?: boolean }; messages: Message[] }>(`/api/conversations/${id}`); if (cur.current !== id || abort.current) return;
      setMsgs(r.messages); setLoadErr(null); const u = r.messages.findLast((m) => m.role === "user" && !m.meta.results); if (u && typed.current && textOf(u.content) === typed.current.trim() && Date.now() - Date.parse(u.created_at) < 600_000) { setText(""); setAtts([]); } if (r.conversation.title) named.current?.({ title: r.conversation.title });
      if (r.conversation.busy) { setErr(null); setLive((l) => (l?.away ? l : { text: "", thinking: "", tools: [], away: true })); poll.current = window.setTimeout(() => void load(), 2500); }
      else setLive((l) => { if (l) queueMicrotask(() => changed.current?.()); return null; });
    } catch (e) { if (cur.current !== id) return; setLoadErr((o) => o ?? (e as ApiError)); poll.current = window.setTimeout(() => void load(), 5000); }
  }, [id]);
  // leaving the page only closes this view of the work; the server carries on
  useEffect(() => { setMsgs(null); setLive(null); setErr(null); setNote(""); setHeld(null); void load(); return () => { clearTimeout(poll.current); abort.current?.abort(); abort.current = null; }; }, [load]);
  // a phone freezes a page in the background and its stream may be dead without saying so: read again on the way back
  useEffect(() => { const f = () => { if (document.hidden) { hid.current = Date.now(); return; } if (hid.current && Date.now() - hid.current > 4000) { abort.current?.abort(); abort.current = null; void load(); } hid.current = 0; }; document.addEventListener("visibilitychange", f); return () => { document.removeEventListener("visibilitychange", f); }; }, [load]);
  // what was being written survives Android closing the app while the camera or gallery is open
  useEffect(() => { if (!id) return; try { const d = JSON.parse(sessionStorage.getItem(`nx_d:${id}`) ?? "null") as { text: string; atts: Att[] } | null; setText(d?.text ?? ""); setAtts(d?.atts ?? []); } catch { /* nothing kept */ } }, [id]);
  useEffect(() => { if (!id || edit) return; try { if (text || atts.length) sessionStorage.setItem(`nx_d:${id}`, JSON.stringify({ text, atts })); else sessionStorage.removeItem(`nx_d:${id}`); } catch { /* full or off */ } }, [id, text, atts, edit]);
  useEffect(() => { if (stick.current) end.current?.scrollIntoView({ block: "end" }); }, [msgs, live, outs]);
  const grow = () => { const a = area.current; if (a) { a.style.height = "auto"; a.style.height = `${Math.min(a.scrollHeight, 160)}px`; } }; useEffect(grow, [text]);

  const go = useCallback(async (body: Record<string, unknown>) => {
    if (!id || abort.current) return; clearTimeout(poll.current); const ac = new AbortController(); abort.current = ac; stick.current = true; setErr(null); setNote(""); setHeld(null); setLive({ text: "", thinking: "", tools: [] });
    let again = false, lost = false, over = false, buf = "", think = "", raf = 0; const flush = () => { raf = 0; const a = buf, b = think; buf = think = ""; setLive((l) => l && { ...l, text: l.text + a, thinking: l.thinking + b }); };
    try {
      await stream<ClientEvent>("/api/chat", { conversationId: id, ...body }, (e) => {
        if (ac.signal.aborted) return;
        if (e.t === "text" || e.t === "thinking") { if (e.t === "text") buf += e.v; else think += e.v; if (!raf) raf = requestAnimationFrame(flush); return; }
        if (e.t === "user") { setMsgs((m) => [...(m ?? []).filter((x) => x.seq < e.message.seq), e.message]); setText(""); setAtts([]); setEdit(null); }
        else if (e.t === "message") { cancelAnimationFrame(raf); raf = 0; buf = think = ""; setMsgs((m) => [...(m ?? []), e.message]); setLive({ text: "", thinking: "", tools: [] }); }
        else if (e.t === "tool") setLive((l) => l && { ...l, tools: [...l.tools, { id: e.id, name: e.name }] });
        else if (e.t === "out") setOuts((o) => ({ ...o, [e.id]: ((o[e.id] ?? "") + e.v).slice(-14_000) }));
        else if (e.t === "result") { setMsgs((m) => (m ?? []).map((x) => (x.role === "assistant" && x.content.some((b) => b.id === e.id) ? { ...x, meta: { ...x.meta, tools: { ...x.meta.tools, [e.id]: e.state } } } : x))); if (e.state.change || e.state.text?.includes("Files it changed")) onChanged?.(); }
        else if (e.t === "approve") { buzz(); setMsgs((m) => (m ?? []).map((x, i, a) => (i === a.length - 1 ? { ...x, meta: { ...x.meta, pending: e.ids, always: e.always } } : x))); }
        else if (e.t === "title") onConversation?.({ title: e.v }); else if (e.t === "trim") setNote(t("المحادثة طويلة: أقدم الرسائل ما انبعتت للنموذج هالمرة.", "Long conversation: the oldest messages weren't sent to the model this time."));
        else if (e.t === "cost") { buzz(); setHeld({ spent: e.spent, limit: e.limit, next: e.next }); }
        else if (e.t === "error") { over = true; if (e.code === "busy") lost = true; else setErr({ code: e.code, detail: e.detail }); }
        else if (e.t === "done") { over = true; if (e.why === "continue") again = true; else if (e.why === "background") lost = true; else if (e.why === "limit") setNote(t("وقف عند الحد. اكبس «كمّل» إذا بدك يكمل.", "Stopped at the limit. Press Continue to go on.")); else if (e.why === "refusal") setNote(t("النموذج رفض يجاوب على هالطلب.", "The model declined this request.")); }
      }, ac.signal);
      if (!over) lost = true; // the connection dropped, the work did not
    } catch (e) { const a = e as ApiError; if (a.code === "network" || a.code === "busy") lost = true; if (a.code !== "busy") setErr({ code: a.code ?? "network", detail: a.detail }); }
    cancelAnimationFrame(raf); if (ac.signal.aborted) return; // whoever ended it took over
    abort.current = null; if (project) onChanged?.();
    if (lost) { setLive((l) => l && { text: "", thinking: "", tools: [], away: true }); return void load(); }
    setLive(null);
    if (again) void goRef.current({ action: "resume" });
  }, [id, load, onChanged, onConversation, project, t]);
  const goRef = useRef(go); goRef.current = go;
  useEffect(() => { if (initial && msgs && !msgs.length && !sent.current) { sent.current = true; void go({ action: "send", text: initial }); } }, [initial, msgs, go]);
  const halt = async () => { buzz(); abort.current?.abort(); abort.current = null; setLive({ text: "", thinking: "", tools: [], away: true }); try { await api("/api/chat/stop", { body: { conversationId: id } }); } catch (e) { toast.err(e); } poll.current = window.setTimeout(() => void load(), 1200); };
  const send = () => { const v = text.trim(); if ((!v && !atts.length) || live || up) return; buzz(); void go({ action: edit ? "edit" : "send", text: v, files: atts, messageId: edit ?? undefined }); };
  const attach = async (l: Iterable<File> | null) => {
    const list = [...(l ?? [])].slice(0, 8 - atts.length); if (!list.length) return; setMenu(false); setUp((n) => n + list.length);
    for (const f of list) { try { const a = await upload(f, (e) => toast.err(e)); setAtts((x) => [...x, a]); } catch (e) { toast.err(e instanceof ApiError ? e : new ApiError("storage")); } setUp((n) => n - 1); }
  };
  const pick = (r: React.RefObject<HTMLInputElement | null>) => { buzz(); r.current?.click(); }, took = (e: React.ChangeEvent<HTMLInputElement>) => { const l = [...(e.target.files ?? [])]; e.target.value = ""; void attach(l); };
  const [hearing, setHearing] = useState(false), rec = useRef<{ stop(): void } | null>(null);
  const dictate = () => {
    if (rec.current) return rec.current.stop(); const W = window as unknown as Record<string, new () => { lang: string; interimResults: boolean; onresult(e: { results: { 0: { transcript: string } }[] }): void; onend(): void; start(): void; stop(): void }>, R = W.SpeechRecognition ?? W.webkitSpeechRecognition; if (!R) return;
    const r = new R(), base = text ? `${text} ` : ""; r.lang = ar ? "ar" : "en-US"; r.interimResults = true; r.onresult = (e) => setText(base + [...e.results].map((x) => x[0].transcript).join("")); r.onend = () => { rec.current = null; setHearing(false); }; rec.current = r; setHearing(true); r.start();
  };
  const [canHear, setCanHear] = useState(false); useEffect(() => setCanHear("SpeechRecognition" in window || "webkitSpeechRecognition" in window), []);

  useSyncExternalStore(uploads.subscribe, uploads.version, () => 0); const sending = atts.some((a) => uploads.of(a.src?.path) !== undefined);
  const all = msgs ?? [], shown = all.filter((m) => !m.meta.results), last = all[all.length - 1], stalled = !live && last?.role === "assistant" && last.meta.stop === "tool_use" && !last.meta.pending?.length;
  /** What each request cost, keyed by the last message it produced. */
  const costs = useMemo(() => { const out = new Map<string, { usd: number; known: boolean }>(); let usd = 0, known = true, any = false, tail = ""; const close = () => { if (any) out.set(tail, { usd, known }); usd = 0; known = true; any = false; }; for (const m of all) { if (m.role === "user" && !m.meta.results) close(); else if (m.role === "assistant") { tail = m.id; if (typeof m.meta.cost === "number") { any = true; usd += m.meta.cost; known &&= m.meta.priced !== false; } } } close(); return out; }, [all]);
  const plan = useMemo(() => { for (let i = all.length - 1; i >= 0; i--) { const c = all[i].content.findLast?.((b) => b.type === "tool_use" && b.name === "update_plan"); if (c) return { steps: ((c.input as { steps?: { title: string; status: string }[] }).steps ?? []), id: String(c.id) }; if (all[i].role === "user" && !all[i].meta.results) return null; } return null; }, [all]);
  const decide = (m: Message, cid: string, v: "yes" | "no" | "always") => { buzz(); const next = { ...choice, [cid]: v }; setChoice(next); if ((m.meta.pending ?? []).every((x) => next[x])) { setChoice({}); void go({ action: "resume", decisions: next }); } };

  return (
    <div className={`relative flex h-full min-h-0 min-w-0 flex-1 flex-col ${drag ? "ring-2 ring-inset ring-glow/70" : ""}`} onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDrag(true); } }} onDragLeave={() => setDrag(false)} onDrop={(e) => { setDrag(false); if (e.dataTransfer.files.length) { e.preventDefault(); void attach(e.dataTransfer.files); } }}>
      <div ref={box} className="scrolly min-h-0 flex-1" onScroll={(e) => { const x = e.currentTarget; stick.current = x.scrollHeight - x.scrollTop - x.clientHeight < 90; }}>
        <div className="mx-auto w-full max-w-3xl space-y-5 px-4 py-5">
          {loadErr ? <Problem error={loadErr} retry={load} /> : id && !msgs ? <Rows n={3} h={90} /> : !shown.length && !live ? hint : null}
          {shown.map((m) => m.role === "user" ? (
            <div key={m.id} className="group flex flex-col items-end gap-1">
              <div className="max-w-[86%] rounded-[22px] rounded-ee-md border border-glow/30 bg-gradient-to-b from-[#7e1527] to-[#5a0f1d] px-4 py-2.5">
                {m.content.some((b) => b.type === "nx_file") && <div className="my-1.5 flex flex-wrap gap-2">{m.content.filter((b) => b.type === "nx_file").map((b) => <FileChip key={String(b.path)} a={b as unknown as Att} />)}</div>}
                <p dir="auto" className="whitespace-pre-wrap break-words text-[15.5px] leading-[1.75]">{textOf(m.content)}</p>
              </div>
              <div className="flex items-center text-muted"><time className="px-1 text-[12px]" dateTime={m.created_at}>{new Date(m.created_at).toLocaleTimeString(ar ? "ar-u-nu-latn" : "en-GB", { hour: "numeric", minute: "2-digit" })}</time><button className="grid h-9 w-9 place-items-center" aria-label={t("نسخ الرسالة", "Copy message")} onClick={() => void copy(textOf(m.content)).then((k) => k && toast.ok(t("انتسخت", "Copied")))}><Copy size={14} /></button><button className="grid h-9 w-9 place-items-center disabled:opacity-30" disabled={!!live} aria-label={t("تعديل الرسالة", "Edit message")} onClick={() => { setEdit(m.id); setText(textOf(m.content)); setAtts(m.content.filter((b) => b.type === "nx_file") as unknown as Att[]); area.current?.focus(); }}><Pencil size={14} /></button></div>
            </div>
          ) : (
            <div key={m.id} className="space-y-3">
              {pieces(m.content).map((p, i) => { if (!("block" in p)) return p.text.trim() ? <div key={i} className="space-y-3"><Md text={p.text} />{p.links.length > 0 && <Links l={p.links} />}</div> : null; const b = p.block; return b.type === "thinking" && b.thinking ? <Thinking key={i} text={String(b.thinking)} /> : b.type === "server_tool_use" ? <p key={i} className="flex items-center gap-2 text-[13.5px] text-muted"><Globe size={15} className="shrink-0" /><span className="shrink-0">{b.name === "web_fetch" ? t("قرأ صفحة", "Read a page") : t("بحث عن", "Searched for")}</span><span dir="auto" className="min-w-0 truncate">{b.name === "web_fetch" ? host(String((b.input as { url?: string })?.url ?? "")) : String((b.input as { query?: string })?.query ?? "")}</span></p> : b.type === "tool_use" ? (b.name === "update_plan" ? (plan?.id === b.id ? <Plan key={i} steps={plan!.steps} /> : null) : (
                <div key={String(b.id)} className="space-y-3"><ToolCard call={b as unknown as Call} state={m.meta.tools?.[String(b.id)]} out={outs[String(b.id)]} pending={!!m.meta.pending?.includes(String(b.id)) && !m.meta.tools?.[String(b.id)] && !live && !choice[String(b.id)]} always={!!m.meta.always?.includes(String(b.id))} decide={(v) => decide(m, String(b.id), v)} running={!!live && m === last && !m.meta.tools?.[String(b.id)]} />{m.meta.tools?.[String(b.id)]?.files?.map((f) => <Made key={f.path} a={f} />)}</div>)) : null; })}
              {m === last && !live && m.meta.stop !== "tool_use" && <div className="flex items-center text-muted"><button className="grid h-10 w-10 place-items-center" aria-label={t("نسخ الرد", "Copy reply")} onClick={() => void copy(textOf(m.content)).then((k) => k && toast.ok(t("انتسخ", "Copied")))}><Copy size={16} /></button><button className="grid h-10 w-10 place-items-center" aria-label={t("رد جديد", "Regenerate")} onClick={() => void go({ action: "regenerate" })}><RefreshCw size={16} /></button>{m.meta.model && <span dir="ltr" className="ps-1 font-mono text-[11.5px]">{plainModel(m.meta.model)}</span>}</div>}
              {costs.has(m.id) && <p className="text-[12.5px] text-muted">{costs.get(m.id)!.known ? <>{live && m === last ? t("لحد هلأ تقريباً", "So far, about") : t("تكلفة الطلب تقريباً", "This request cost about")} <span dir="ltr" className="num">{money(costs.get(m.id)!.usd, ar)}</span></> : t("سعر هالنموذج مش معروف عنا، شوف التكلفة بحساب المزوّد.", "We don't have this model's price; see the cost in the provider's account.")}</p>}
            </div>
          ))}
          {live && (live.text || live.thinking || live.tools.length ? <div className="space-y-3">{live.thinking && <Thinking text={live.thinking} live={!live.text && !live.tools.length} />}{live.text && <Md text={live.text} />}{live.tools.filter((x) => x.name !== "update_plan").map((x) => <p key={x.id} className="flex items-center gap-2 text-[13.5px] text-muted"><Spin size={15} />{x.name === "run_command" ? t("بيجهّز أمر", "Preparing a command") : x.name === "run_code" ? t("بيجهّز الشغل", "Preparing the work") : x.name === "view" ? t("بيتفرّج على النتيجة", "Looking at the result") : x.name === "send_file" ? t("بيبعت الملف", "Sending the file") : x.name.startsWith("web_") ? t("بيبحث بالويب", "Searching the web") : x.name.includes("file") ? t("بيكتب على ملف", "Working on a file") : t("بيشتغل", "Working")}</p>)}</div> : <p className="caret text-[14px] text-muted">{live.away ? t("الشغل ماشي", "Working on it") : t("لحظة", "One moment")}</p>)}
          {note && <p className="text-[13.5px] leading-6 text-muted">{note}</p>}
          {live && project && <NotifyCard />}
          {err && <div className="card flex items-start gap-3 border-glow/40 p-4"><AlertTriangle size={19} className="mt-1 shrink-0 text-glow" /><div className="min-w-0 flex-1"><p className="break-words text-[14.5px] leading-7">{errText(err.code, err.detail, ar)}</p>{!err.code.startsWith("no_") && <button className="mt-1 min-h-[40px] text-[14px] font-bold text-[#ff8096]" onClick={() => { const l = all[all.length - 1]; void go({ action: !l ? "send" : l.role === "user" || l.meta.stop === "tool_use" ? "resume" : "regenerate", text }); }}>{t("جرّب مرة تانية", "Try again")}</button>}</div></div>}
          {held && !live && <div className="card space-y-3 border-warn/50 p-4"><div><p className="font-bold">{t("وصل الطلب للسقف", "This request reached its limit")}</p><p className="mt-1 text-[14px] leading-7 text-[#c4c8d1]">{held.spent > 0 ? <>{t("صرف لحد هلأ تقريباً", "Spent so far, about")} <span dir="ltr" className="num">{money(held.spent, ar)}</span>. </> : null}{t("السقف", "Limit")} <span dir="ltr" className="num">${held.limit.toFixed(2)}</span>. {t("الخطوة الجاي بتكلف على الأقل تقريباً", "The next step costs at least about")} <span dir="ltr" className="num">{money(held.next, ar)}</span>. {t("إذا كمّلت بيشتغل لحد السقف الجاي وبيرجع يسألك.", "If you continue, it works up to the next limit and asks again.")}</p></div><div className="grid grid-cols-2 gap-2.5"><button className="btn-soft" onClick={() => setHeld(null)}>{t("وقّف هون", "Stop here")}</button><button className="btn-red" onClick={() => void go({ action: "resume", more: true })}>{t("كمّل", "Continue")}</button></div></div>}
          {!held && !live && !err && last?.role === "assistant" && last.meta.stop === "max_tokens" && <button className="btn-soft" onClick={() => void go({ action: "resume", go: true })}><Play size={16} />{t("كمّل", "Continue")}</button>}
          {!held && (stalled || (!live && !err && last?.role === "user" && !!msgs)) && <button className="btn-soft" onClick={() => void go({ action: "resume" })}><Play size={16} />{t("كمّل", "Continue")}</button>}
          <div ref={end} />
        </div>
      </div>
      <div className="shrink-0 px-3 pt-2" style={{ paddingBottom: "calc(10px + var(--bottom))" }}>
        <div className="mx-auto max-w-3xl rounded-[26px] border border-white/10 bg-[#12141a] p-1.5 shadow-lift focus-within:border-glow/50">
          {edit && <p className="flex items-center justify-between ps-3 text-[13px] text-warn">{t("تعديل رسالة: اللي بعدها بينحذف", "Editing: later messages are removed")}<button className="icon-btn" aria-label={t("إلغاء التعديل", "Cancel editing")} onClick={() => { setEdit(null); setText(""); setAtts([]); }}><X size={16} /></button></p>}
          {(atts.length > 0 || up > 0) && <div className="noscroll flex gap-2 overflow-x-auto p-1.5">{atts.map((a) => <FileChip key={a.path} a={a} drop={() => setAtts((x) => x.filter((y) => y !== a))} />)}{up > 0 && <span className="grid h-16 w-16 shrink-0 place-items-center rounded-xl bg-white/[.05]" role="status" aria-label={t("عم يرفع", "Uploading")}><Spin /></span>}</div>}
          {sending && <p className="px-3 pb-1 text-[12.5px] leading-6 text-muted">{t("الأصل عم يرفع. فيك تبعت هلأ وهو بيكمّل، بس لا تسكّر التطبيق.", "The original is uploading. You can send now and it goes on; just keep the app open.")}</p>}
          <div className="flex items-end gap-0.5">
            <button className="icon-btn text-muted" aria-label={t("أرفق ملف", "Attach a file")} onClick={() => { buzz(); if (matchMedia("(pointer:coarse)").matches) setMenu(true); else file.current?.click(); }}><Paperclip size={20} /></button>
            <input ref={file} type="file" multiple className="sr-only" tabIndex={-1} aria-hidden onChange={took} /><input ref={pics} type="file" accept="image/*,video/*" multiple className="sr-only" tabIndex={-1} aria-hidden onChange={took} /><input ref={cam} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-hidden onChange={took} />
            <textarea ref={area} rows={1} dir="auto" value={text} onChange={(e) => setText(e.target.value)} onPaste={(e) => { const l = [...e.clipboardData.files]; if (l.length) { e.preventDefault(); void attach(l); } }} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia("(pointer:fine)").matches) { e.preventDefault(); send(); } }} placeholder={project ? t("شو بدك تبني أو تعدّل؟", "What should we build or change?") : t("اكتب رسالتك", "Write a message")} aria-label={t("الرسالة", "Message")} className="max-h-40 min-h-[44px] min-w-0 flex-1 resize-none bg-transparent px-1.5 py-2.5 text-[16px] leading-6 outline-none placeholder:text-muted/80" />
            {canHear && !live && !text && <button className={`icon-btn ${hearing ? "text-glow" : "text-muted"}`} aria-label={t("إملاء صوتي", "Dictate")} aria-pressed={hearing} onClick={dictate}><Mic size={20} /></button>}
            {live ? <button className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white text-black active:scale-90" aria-label={t("أوقف", "Stop")} onClick={() => void halt()}><Square size={15} fill="currentColor" /></button> : <button className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-gradient-to-b from-glow to-accent text-white transition active:scale-90 disabled:opacity-35" disabled={(!text.trim() && !atts.length) || up > 0 || !id} aria-label={t("ابعت", "Send")} onClick={send}><ArrowUp size={21} strokeWidth={2.4} /></button>}
          </div>
        </div>
      </div>
      <Sheet open={menu} onClose={() => setMenu(false)} title={t("أرفق", "Attach")}><div className="grid grid-cols-3 gap-2.5">{([[t("صور وفيديو", "Photos, video"), ImageIcon, pics], [t("الكاميرا", "Camera"), Camera, cam], [t("ملف", "File"), FileText, file]] as const).map(([l, I, r]) => <button key={l} className="card flex min-h-[96px] flex-col items-center justify-center gap-2.5 text-[14.5px] font-semibold active:scale-[.97]" onClick={() => pick(r)}><I size={25} className="text-glow" />{l}</button>)}</div><p className="mt-4 text-[13px] leading-6 text-muted">{t("صور، فيديو، صوت، PDF، Word، Excel، PowerPoint، ZIP، وأي ملف تاني. لحد 8 ملفات بالرسالة و50MB للملف. الفيديو الأكبر بنبعت لقطاته بس.", "Images, video, sound, PDF, Word, Excel, PowerPoint, ZIP and any other file. Up to 8 per message, 50 MB each. For a larger video only its frames are sent.")}</p></Sheet>
    </div>
  );
}
export const Hint = ({ title, body, picks, onPick }: { title: string; body: string; picks: string[]; onPick(s: string): void }) => <div><Empty icon={<Search size={26} />} title={title} body={body} /><div className="space-y-2.5">{picks.map((p) => <button key={p} className="card w-full px-4 py-3.5 text-start text-[15px] active:scale-[.99]" onClick={() => onPick(p)}>{p}</button>)}</div></div>;
