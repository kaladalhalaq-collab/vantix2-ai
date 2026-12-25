"use client";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowUp, Check, ChevronDown, Circle, CircleDot, Copy, FilePlus2, FileSearch, FileText, FolderTree, ListChecks, Mic, Paperclip, Pencil, Play, Plug, RefreshCw, Search, Square, Terminal, Trash2, X } from "lucide-react";
import { createBrowserClient } from "@supabase/ssr";
import { api, ApiError, stream } from "./api";
import { errText, useT } from "./i18n";
import { buzz, Empty, Problem, Rows, Spin, useUi } from "./ui";
import Md, { copy } from "./Md";
import Diff, { counts } from "./Diff";
import type { ClientEvent, Conversation, Message, ToolState } from "@/lib/engine";
import type { Block } from "@/lib/ai/types";

/** Dollars, short: under a cent is said in words rather than shown as $0.00. */
const money = (n: number, ar: boolean) => n < 0.01 ? (ar ? "أقل من سنت" : "under 1 cent") : `$${n.toFixed(2)}`;
type Call = { id: string; name: string; input: Record<string, unknown> };
type Live = { text: string; thinking: string; tools: { id: string; name: string }[] };
type Att = { path: string; name: string; media: string; size: number };
export const browserDb = () => createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
const textOf = (b: Block[]) => b.filter((x) => x.type === "text").map((x) => String(x.text)).join("\n\n");
const ICON: Record<string, typeof Play> = { update_plan: ListChecks, list_files: FolderTree, read_file: FileText, search: FileSearch, write_file: FilePlus2, edit_file: Pencil, delete_file: Trash2, run_command: Terminal, connector_tools: Plug, use_connector: Plug };

function Plan({ steps }: { steps: { title: string; status: string }[] }) { return <ul className="card divide-y divide-white/[.06] px-4">{steps.map((s, i) => <li key={i} className="flex min-h-[44px] items-center gap-3 py-2 text-[14.5px]">{s.status === "done" ? <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-good text-[#04130b]"><Check size={13} strokeWidth={3} /></span> : s.status === "doing" ? <CircleDot size={20} className="shrink-0 text-glow" /> : <Circle size={20} className="shrink-0 text-white/25" />}<span dir="auto" className={s.status === "done" ? "text-[#c4c8d1]" : s.status === "todo" ? "text-muted" : "font-semibold"}>{s.title}</span></li>)}</ul>; }
const ToolCard = memo(function ToolCard({ call, state, out, pending, always, decide, running }: { call: Call; state?: ToolState; out?: string; pending: boolean; always?: boolean; decide?(v: "yes" | "no" | "always"): void; running: boolean }) {
  const { t } = useT(), [open, setOpen] = useState(false), I = ICON[call.name] ?? Play, link = call.name === "use_connector" || call.name === "connector_tools", target = String(link ? `${call.input.connector ?? ""}${call.input.tool ? ` / ${call.input.tool}` : ""}` : call.input.command ?? call.input.path ?? call.input.query ?? call.input.folder ?? "");
  const label: Record<string, string> = { list_files: t("بيتصفح الملفات", "Listing files"), read_file: t("بيقرأ", "Reading"), search: t("بيبحث", "Searching"), write_file: t("كتب", "Wrote"), edit_file: t("عدّل", "Edited"), delete_file: t("حذف", "Delete"), run_command: t("أمر", "Command"), connector_tools: t("بيتعرّف على", "Looking up"), use_connector: t("خدمة", "Service") };
  const ch = state?.change, n = useMemo(() => (ch && !("big" in ch) ? counts(ch.before, ch.after) : null), [ch]), body = out ?? state?.text;
  useEffect(() => { if (pending) setOpen(true); }, [pending]);
  return (
    <div className={`overflow-hidden rounded-2xl border ${pending ? "border-warn/60 bg-warn/[.06]" : "border-white/[.08] bg-white/[.03]"}`}>
      <button className="flex min-h-[46px] w-full items-center gap-2.5 px-3.5 py-2 text-start" aria-expanded={open} onClick={() => setOpen(!open)}>
        {running ? <Spin size={16} /> : state?.ok === false ? <AlertTriangle size={16} className="shrink-0 text-warn" /> : <I size={16} className={`shrink-0 ${state ? "text-good" : "text-muted"}`} />}
        <span className="shrink-0 text-[13.5px] font-semibold">{label[call.name] ?? call.name}</span><span dir="ltr" className="min-w-0 flex-1 truncate text-start font-mono text-[12.5px] text-muted">{target}</span>
        {n && <span dir="ltr" className="shrink-0 font-mono text-[12px]"><span className="text-good">+{n.add}</span> <span className="text-glow">−{n.del}</span></span>}<ChevronDown size={15} className={`shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <div className="border-t border-white/[.07]">
        {call.name === "run_command" && <pre dir="ltr" className="whitespace-pre-wrap break-all px-3.5 pt-3 text-left font-mono text-[13px]">$ {target}</pre>}
        {pending && (call.name === "run_command" || link) && !!call.input.reason && <p dir="auto" className="px-3.5 pt-2 text-[14px] text-[#c4c8d1]">{String(call.input.reason)}</p>}
        {call.name === "use_connector" && <pre dir="ltr" className="scrolly max-h-64 overflow-auto whitespace-pre-wrap break-words px-3.5 pt-3 text-left font-mono text-[12.5px]">{JSON.stringify(call.input.input ?? {}, null, 2).slice(0, 8000)}</pre>}
        {pending && call.name === "write_file" && <pre dir="ltr" className="scrolly max-h-64 overflow-auto p-3.5 text-left font-mono text-[12.5px]">{String(call.input.content ?? "").slice(0, 8000)}</pre>}
        {pending && call.name === "edit_file" && <Diff before={String(call.input.old_text ?? "")} after={String(call.input.new_text ?? "")} />}
        {ch && !("big" in ch) ? <div className="scrolly max-h-80 overflow-y-auto"><Diff before={ch.before} after={ch.after} /></div> : body && !(pending && !out) && <pre dir="ltr" className="scrolly max-h-72 overflow-auto whitespace-pre-wrap break-words p-3.5 text-left font-mono text-[12.5px] leading-[1.6] text-[#b9bec9]">{body.slice(-12_000)}</pre>}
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
  const abort = useRef<AbortController | null>(null), end = useRef<HTMLDivElement>(null), box = useRef<HTMLDivElement>(null), stick = useRef(true), area = useRef<HTMLTextAreaElement>(null), file = useRef<HTMLInputElement>(null), sent = useRef(false);
  const load = useCallback(async () => { if (!id) return; try { const r = await api<{ conversation: Conversation; messages: Message[] }>(`/api/conversations/${id}`); setMsgs(r.messages); setLoadErr(null); } catch (e) { setLoadErr(e as ApiError); } }, [id]);
  useEffect(() => { setMsgs(null); setLive(null); setErr(null); setNote(""); setHeld(null); void load(); return () => abort.current?.abort(); }, [load]);
  useEffect(() => { if (stick.current) end.current?.scrollIntoView({ block: "end" }); }, [msgs, live, outs]);
  const grow = () => { const a = area.current; if (a) { a.style.height = "auto"; a.style.height = `${Math.min(a.scrollHeight, 160)}px`; } }; useEffect(grow, [text]);

  const go = useCallback(async (body: Record<string, unknown>) => {
    if (!id || abort.current) return; const ac = new AbortController(); abort.current = ac; stick.current = true; setErr(null); setNote(""); setHeld(null); setLive({ text: "", thinking: "", tools: [] });
    let again = false, buf = "", think = "", raf = 0; const flush = () => { raf = 0; const a = buf, b = think; buf = think = ""; setLive((l) => l && { ...l, text: l.text + a, thinking: l.thinking + b }); };
    try {
      await stream<ClientEvent>("/api/chat", { conversationId: id, ...body }, (e) => {
        if (e.t === "text" || e.t === "thinking") { if (e.t === "text") buf += e.v; else think += e.v; if (!raf) raf = requestAnimationFrame(flush); return; }
        if (e.t === "user") { setMsgs((m) => [...(m ?? []).filter((x) => x.seq < e.message.seq), e.message]); setText(""); setAtts([]); setEdit(null); }
        else if (e.t === "message") { cancelAnimationFrame(raf); raf = 0; buf = think = ""; setMsgs((m) => [...(m ?? []), e.message]); setLive({ text: "", thinking: "", tools: [] }); }
        else if (e.t === "tool") setLive((l) => l && { ...l, tools: [...l.tools, { id: e.id, name: e.name }] });
        else if (e.t === "out") setOuts((o) => ({ ...o, [e.id]: ((o[e.id] ?? "") + e.v).slice(-14_000) }));
        else if (e.t === "result") { setMsgs((m) => (m ?? []).map((x) => (x.role === "assistant" && x.content.some((b) => b.id === e.id) ? { ...x, meta: { ...x.meta, tools: { ...x.meta.tools, [e.id]: e.state } } } : x))); if (e.state.change || e.state.text?.includes("Files it changed")) onChanged?.(); }
        else if (e.t === "approve") { buzz(); setMsgs((m) => (m ?? []).map((x, i, a) => (i === a.length - 1 ? { ...x, meta: { ...x.meta, pending: e.ids, always: e.always } } : x))); }
        else if (e.t === "title") onConversation?.({ title: e.v }); else if (e.t === "trim") setNote(t("المحادثة طويلة: أقدم الرسائل ما انبعتت للنموذج هالمرة.", "Long conversation: the oldest messages weren't sent to the model this time."));
        else if (e.t === "cost") { buzz(); setHeld({ spent: e.spent, limit: e.limit, next: e.next }); }
        else if (e.t === "error") setErr({ code: e.code, detail: e.detail });
        else if (e.t === "done") { if (e.why === "continue") again = true; else if (e.why === "limit") setNote(t("وقف عند الحد. اكبس «كمّل» إذا بدك يكمل.", "Stopped at the limit. Press Continue to go on.")); else if (e.why === "refusal") setNote(t("النموذج رفض يجاوب على هالطلب.", "The model declined this request.")); }
      }, ac.signal);
    } catch (e) { const a = e as ApiError; setErr({ code: a.code ?? "network", detail: a.detail }); }
    cancelAnimationFrame(raf); abort.current = null; setLive(null); if (project) onChanged?.();
    if (ac.signal.aborted) setTimeout(() => void load(), 700);
    if (again && !ac.signal.aborted) void goRef.current({ action: "resume" });
  }, [id, load, onChanged, onConversation, project, t]);
  const goRef = useRef(go); goRef.current = go;
  useEffect(() => { if (initial && msgs && !msgs.length && !sent.current) { sent.current = true; void go({ action: "send", text: initial }); } }, [initial, msgs, go]);
  const send = () => { const v = text.trim(); if ((!v && !atts.length) || live || up) return; buzz(); void go({ action: edit ? "edit" : "send", text: v, files: atts, messageId: edit ?? undefined }); };
  const attach = async (l: FileList | null) => {
    if (!l) return; const db = browserDb(), { data } = await db.auth.getUser(); if (!data.user) return;
    for (const f of [...l].slice(0, 8 - atts.length)) {
      const media = /^image\/(png|jpeg|webp|gif)$|^application\/pdf$/.test(f.type) ? f.type : /^(text\/|application\/(json|xml|javascript|x-))/.test(f.type) || /\.(md|txt|csv|json|tsx?|jsx?|css|html|py|sql|ya?ml|toml|go|rs|java|kt|php|rb|sh|log)$/i.test(f.name) ? "text/plain" : "";
      const cap = media.startsWith("image/") ? 5 : media === "application/pdf" ? 20 : 1;
      if (!media || f.size > cap * 1_048_576) { toast.err(new ApiError(media ? "file_big" : "binary")); continue; }
      setUp((n) => n + 1); const path = `${data.user.id}/${crypto.randomUUID()}`, { error } = await db.storage.from("nx-files").upload(path, media === "text/plain" ? new Blob([await f.arrayBuffer()], { type: media }) : f, { contentType: media }); setUp((n) => n - 1);
      if (error) toast.err(new ApiError("network")); else setAtts((a) => [...a, { path, name: f.name, media, size: f.size }]);
    }
  };
  const [hearing, setHearing] = useState(false), rec = useRef<{ stop(): void } | null>(null);
  const dictate = () => {
    if (rec.current) return rec.current.stop(); const W = window as unknown as Record<string, new () => { lang: string; interimResults: boolean; onresult(e: { results: { 0: { transcript: string } }[] }): void; onend(): void; start(): void; stop(): void }>, R = W.SpeechRecognition ?? W.webkitSpeechRecognition; if (!R) return;
    const r = new R(), base = text ? `${text} ` : ""; r.lang = ar ? "ar" : "en-US"; r.interimResults = true; r.onresult = (e) => setText(base + [...e.results].map((x) => x[0].transcript).join("")); r.onend = () => { rec.current = null; setHearing(false); }; rec.current = r; setHearing(true); r.start();
  };
  const [canHear, setCanHear] = useState(false); useEffect(() => setCanHear("SpeechRecognition" in window || "webkitSpeechRecognition" in window), []);

  const all = msgs ?? [], shown = all.filter((m) => !m.meta.results), last = all[all.length - 1], stalled = !live && last?.role === "assistant" && last.meta.stop === "tool_use" && !last.meta.pending?.length;
  /** What each request cost, keyed by the last message it produced. */
  const costs = useMemo(() => { const out = new Map<string, { usd: number; known: boolean }>(); let usd = 0, known = true, any = false, tail = ""; const close = () => { if (any) out.set(tail, { usd, known }); usd = 0; known = true; any = false; }; for (const m of all) { if (m.role === "user" && !m.meta.results) close(); else if (m.role === "assistant") { tail = m.id; if (typeof m.meta.cost === "number") { any = true; usd += m.meta.cost; known &&= m.meta.priced !== false; } } } close(); return out; }, [all]);
  const plan = useMemo(() => { for (let i = all.length - 1; i >= 0; i--) { const c = all[i].content.findLast?.((b) => b.type === "tool_use" && b.name === "update_plan"); if (c) return { steps: ((c.input as { steps?: { title: string; status: string }[] }).steps ?? []), id: String(c.id) }; if (all[i].role === "user" && !all[i].meta.results) return null; } return null; }, [all]);
  const decide = (m: Message, cid: string, v: "yes" | "no" | "always") => { buzz(); const next = { ...choice, [cid]: v }; setChoice(next); if ((m.meta.pending ?? []).every((x) => next[x])) { setChoice({}); void go({ action: "resume", decisions: next }); } };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={box} className="scrolly min-h-0 flex-1" onScroll={(e) => { const x = e.currentTarget; stick.current = x.scrollHeight - x.scrollTop - x.clientHeight < 90; }}>
        <div className="mx-auto w-full max-w-3xl space-y-5 px-4 py-5">
          {loadErr ? <Problem error={loadErr} retry={load} /> : id && !msgs ? <Rows n={3} h={90} /> : !shown.length && !live ? hint : null}
          {shown.map((m) => m.role === "user" ? (
            <div key={m.id} className="group flex flex-col items-end gap-1">
              <div className="max-w-[86%] rounded-[22px] rounded-ee-md border border-glow/30 bg-gradient-to-b from-[#7e1527] to-[#5a0f1d] px-4 py-2.5">
                {m.content.filter((b) => b.type === "nx_file").map((b) => <p key={String(b.path)} className="mb-1.5 flex items-center gap-2 rounded-xl bg-black/25 px-2.5 py-1.5 text-[13px]"><FileText size={15} /><span className="truncate">{String(b.name)}</span></p>)}
                <p dir="auto" className="whitespace-pre-wrap break-words text-[15.5px] leading-[1.75]">{textOf(m.content)}</p>
              </div>
              <div className="flex items-center text-muted"><time className="px-1 text-[12px]" dateTime={m.created_at}>{new Date(m.created_at).toLocaleTimeString(ar ? "ar-u-nu-latn" : "en-GB", { hour: "numeric", minute: "2-digit" })}</time><button className="grid h-9 w-9 place-items-center" aria-label={t("نسخ الرسالة", "Copy message")} onClick={() => void copy(textOf(m.content)).then((k) => k && toast.ok(t("انتسخت", "Copied")))}><Copy size={14} /></button><button className="grid h-9 w-9 place-items-center disabled:opacity-30" disabled={!!live} aria-label={t("تعديل الرسالة", "Edit message")} onClick={() => { setEdit(m.id); setText(textOf(m.content)); setAtts(m.content.filter((b) => b.type === "nx_file") as unknown as Att[]); area.current?.focus(); }}><Pencil size={14} /></button></div>
            </div>
          ) : (
            <div key={m.id} className="space-y-3">
              {m.content.map((b, i) => b.type === "thinking" && b.thinking ? <Thinking key={i} text={String(b.thinking)} /> : b.type === "text" ? <Md key={i} text={String(b.text)} /> : b.type === "tool_use" ? (b.name === "update_plan" ? (plan?.id === b.id ? <Plan key={i} steps={plan!.steps} /> : null) : (
                <ToolCard key={String(b.id)} call={b as unknown as Call} state={m.meta.tools?.[String(b.id)]} out={outs[String(b.id)]} pending={!!m.meta.pending?.includes(String(b.id)) && !m.meta.tools?.[String(b.id)] && !live && !choice[String(b.id)]} always={!!m.meta.always?.includes(String(b.id))} decide={(v) => decide(m, String(b.id), v)} running={!!live && m === last && !m.meta.tools?.[String(b.id)]} />)) : null)}
              {m === last && !live && m.meta.stop !== "tool_use" && <div className="flex items-center text-muted"><button className="grid h-10 w-10 place-items-center" aria-label={t("نسخ الرد", "Copy reply")} onClick={() => void copy(textOf(m.content)).then((k) => k && toast.ok(t("انتسخ", "Copied")))}><Copy size={16} /></button><button className="grid h-10 w-10 place-items-center" aria-label={t("رد جديد", "Regenerate")} onClick={() => void go({ action: "regenerate" })}><RefreshCw size={16} /></button>{m.meta.model && <span dir="ltr" className="ps-1 font-mono text-[11.5px]">{m.meta.model}</span>}</div>}
              {costs.has(m.id) && <p className="text-[12.5px] text-muted">{costs.get(m.id)!.known ? <>{live && m === last ? t("لحد هلأ تقريباً", "So far, about") : t("تكلفة الطلب تقريباً", "This request cost about")} <span dir="ltr" className="num">{money(costs.get(m.id)!.usd, ar)}</span></> : t("سعر هالنموذج مش معروف عنا، شوف التكلفة بحساب Anthropic.", "We don't have this model's price; see the cost in your Anthropic account.")}</p>}
            </div>
          ))}
          {live && (live.text || live.thinking || live.tools.length ? <div className="space-y-3">{live.thinking && <Thinking text={live.thinking} live={!live.text && !live.tools.length} />}{live.text && <Md text={live.text} />}{live.tools.filter((x) => x.name !== "update_plan").map((x) => <p key={x.id} className="flex items-center gap-2 text-[13.5px] text-muted"><Spin size={15} />{x.name === "run_command" ? t("بيجهّز أمر", "Preparing a command") : x.name.includes("file") ? t("بيكتب على ملف", "Working on a file") : t("بيشتغل", "Working")}</p>)}</div> : <p className="caret text-[14px] text-muted">{t("لحظة", "One moment")}</p>)}
          {note && <p className="text-[13.5px] leading-6 text-muted">{note}</p>}
          {err && <div className="card flex items-start gap-3 border-glow/40 p-4"><AlertTriangle size={19} className="mt-1 shrink-0 text-glow" /><div className="min-w-0 flex-1"><p className="break-words text-[14.5px] leading-7">{errText(err.code, err.detail, ar)}</p>{!err.code.startsWith("no_") && <button className="mt-1 min-h-[40px] text-[14px] font-bold text-[#ff8096]" onClick={() => { const l = all[all.length - 1]; void go({ action: !l ? "send" : l.role === "user" || l.meta.stop === "tool_use" ? "resume" : "regenerate", text }); }}>{t("جرّب مرة تانية", "Try again")}</button>}</div></div>}
          {held && !live && <div className="card space-y-3 border-warn/50 p-4"><div><p className="font-bold">{t("وصل الطلب للسقف", "This request reached its limit")}</p><p className="mt-1 text-[14px] leading-7 text-[#c4c8d1]">{held.spent > 0 ? <>{t("صرف لحد هلأ تقريباً", "Spent so far, about")} <span dir="ltr" className="num">{money(held.spent, ar)}</span>. </> : null}{t("السقف", "Limit")} <span dir="ltr" className="num">${held.limit.toFixed(2)}</span>. {t("الخطوة الجاي بتكلف على الأقل تقريباً", "The next step costs at least about")} <span dir="ltr" className="num">{money(held.next, ar)}</span>. {t("إذا كمّلت بيشتغل لحد السقف الجاي وبيرجع يسألك.", "If you continue, it works up to the next limit and asks again.")}</p></div><div className="grid grid-cols-2 gap-2.5"><button className="btn-soft" onClick={() => setHeld(null)}>{t("وقّف هون", "Stop here")}</button><button className="btn-red" onClick={() => void go({ action: "resume", more: true })}>{t("كمّل", "Continue")}</button></div></div>}
          {!held && (stalled || (!live && !err && last?.role === "user" && !!msgs)) && <button className="btn-soft" onClick={() => void go({ action: "resume" })}><Play size={16} />{t("كمّل", "Continue")}</button>}
          <div ref={end} />
        </div>
      </div>
      <div className="shrink-0 px-3 pt-2" style={{ paddingBottom: "calc(10px + var(--bottom))" }}>
        <div className="mx-auto max-w-3xl rounded-[26px] border border-white/10 bg-[#12141a] p-1.5 shadow-lift focus-within:border-glow/50">
          {edit && <p className="flex items-center justify-between ps-3 text-[13px] text-warn">{t("تعديل رسالة: اللي بعدها بينحذف", "Editing: later messages are removed")}<button className="icon-btn" aria-label={t("إلغاء التعديل", "Cancel editing")} onClick={() => { setEdit(null); setText(""); setAtts([]); }}><X size={16} /></button></p>}
          {(atts.length > 0 || up > 0) && <div className="noscroll flex gap-2 overflow-x-auto p-1.5">{atts.map((a) => <span key={a.path} className="flex h-10 shrink-0 items-center gap-2 rounded-xl bg-white/[.07] ps-3 text-[13px]"><FileText size={15} /><span className="max-w-[130px] truncate">{a.name}</span><button className="grid h-10 w-9 place-items-center" aria-label={t("شيل الملف", "Remove file")} onClick={() => setAtts((x) => x.filter((y) => y !== a))}><X size={14} /></button></span>)}{up > 0 && <span className="grid h-10 w-10 place-items-center"><Spin /></span>}</div>}
          <div className="flex items-end gap-0.5">
            <button className="icon-btn text-muted" aria-label={t("أرفق ملف", "Attach a file")} onClick={() => file.current?.click()}><Paperclip size={20} /></button><input ref={file} type="file" multiple hidden onChange={(e) => { void attach(e.target.files); e.target.value = ""; }} />
            <textarea ref={area} rows={1} dir="auto" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia("(pointer:fine)").matches) { e.preventDefault(); send(); } }} placeholder={project ? t("شو بدك تبني أو تعدّل؟", "What should we build or change?") : t("اكتب رسالتك", "Write a message")} aria-label={t("الرسالة", "Message")} className="max-h-40 min-h-[44px] min-w-0 flex-1 resize-none bg-transparent px-1.5 py-2.5 text-[16px] leading-6 outline-none placeholder:text-muted/80" />
            {canHear && !live && !text && <button className={`icon-btn ${hearing ? "text-glow" : "text-muted"}`} aria-label={t("إملاء صوتي", "Dictate")} aria-pressed={hearing} onClick={dictate}><Mic size={20} /></button>}
            {live ? <button className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white text-black active:scale-90" aria-label={t("أوقف", "Stop")} onClick={() => { buzz(); abort.current?.abort(); }}><Square size={15} fill="currentColor" /></button> : <button className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-gradient-to-b from-glow to-accent text-white transition active:scale-90 disabled:opacity-35" disabled={(!text.trim() && !atts.length) || up > 0 || !id} aria-label={t("ابعت", "Send")} onClick={send}><ArrowUp size={21} strokeWidth={2.4} /></button>}
          </div>
        </div>
      </div>
    </div>
  );
}
export const Hint = ({ title, body, picks, onPick }: { title: string; body: string; picks: string[]; onPick(s: string): void }) => <div><Empty icon={<Search size={26} />} title={title} body={body} /><div className="space-y-2.5">{picks.map((p) => <button key={p} className="card w-full px-4 py-3.5 text-start text-[15px] active:scale-[.99]" onClick={() => onPick(p)}>{p}</button>)}</div></div>;
