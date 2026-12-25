"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Activity, CodeXml, FolderTree, GitCompare, History, MonitorPlay, Plus, Settings2, SlidersHorizontal, Sparkles, SquareTerminal } from "lucide-react";
import { api, ApiError, useApi } from "../api";
import { ago, useT } from "../i18n";
import { buzz, Empty, Problem, Rows, Sheet, Spin, useUi } from "../ui";
import { Bar } from "../Shell";
import { ModelButton, ModelSheet, ParamsForm, useModels } from "../Models";
import Thread, { Hint } from "../Thread";
import Files, { FileView } from "./Files";
import { GitPanel, PreviewPanel, TerminalPanel } from "./Panels";
import type { Conversation } from "@/lib/engine";
import type { Project } from "@/lib/workspace";
export type ProjectRes = { project: Project; changes: number; activity: { id: number; action: string; detail: Record<string, unknown>; at: string }[]; runs: { id: string; cmd: string; status: string; created_at: string }[]; sessions: { id: string; title: string; model: string; updated_at: string }[]; canRun: boolean };
type Tab = "agent" | "files" | "git" | "term" | "view";
export default function Studio({ id }: { id: string }) {
  const { t, ar } = useT(), { toast } = useUi(), models = useModels(), p = useApi<ProjectRes>(`/api/projects/${id}`);
  const [tab, setTab] = useState<Tab>("agent"), [wide, setWide] = useState(false), [version, setVersion] = useState(0), [file, setFile] = useState<{ path: string; line?: number } | null>(null), [conv, setConv] = useState<Conversation | null>(null), [first, setFirst] = useState<string>(), [sheet, setSheet] = useState<"model" | "params" | "sessions" | "activity" | null>(null), [params, setParams] = useState<Conversation["params"]>({}), [err, setErr] = useState<ApiError | null>(null), [making, setMaking] = useState(false);
  useEffect(() => { const m = matchMedia("(min-width: 1024px)"), f = () => { setWide(m.matches); if (m.matches) setTab((x) => (x === "agent" ? "files" : x)); }; f(); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, []);
  const reloadP = p.reload, bump = useCallback(() => { setVersion((v) => v + 1); void reloadP(); }, [reloadP]);
  const openConv = useCallback(async (cid: string) => { try { setConv((await api<{ conversation: Conversation }>(`/api/conversations/${cid}`)).conversation); setSheet(null); } catch (e) { setErr(e as ApiError); } }, []);
  const fresh = useCallback(async () => { setMaking(true); setErr(null); try { const r = await api<{ conversation: Conversation }>("/api/conversations", { body: { kind: "agent", projectId: id } }); setFirst(undefined); setConv(r.conversation); setSheet(null); void reloadP(); } catch (e) { setErr(e as ApiError); } setMaking(false); }, [id, reloadP]);
  const ready = !!p.data, latest = p.data?.sessions[0]?.id; const [booted, setBooted] = useState(false);
  useEffect(() => { if (!ready || booted) return; setBooted(true); if (latest) void openConv(latest); else void fresh(); }, [ready, booted, latest, openConv, fresh]);
  const patch = async (b: object) => { try { const r = await api<{ conversation: Conversation }>(`/api/conversations/${conv!.id}`, { method: "PATCH", body: b }); setConv((o) => o && { ...o, ...r.conversation }); } catch (e) { toast.err(e); } };
  if (p.error && !p.data) return <div className="mx-auto max-w-md px-4 pt-24"><Problem error={p.error} retry={p.reload} /></div>;
  if (!p.data) return <div className="p-4 pt-20"><Rows n={5} /></div>;
  const pr = p.data.project, base = { project: pr, version, bump, canRun: p.data.canRun };
  const tabs = ([["agent", t("المساعد", "Agent"), Sparkles], ["files", t("الملفات", "Files"), FolderTree], ["git", t("التغييرات", "Changes"), GitCompare], ["term", t("تيرمنال", "Terminal"), SquareTerminal], ["view", t("المعاينة", "Preview"), MonitorPlay]] as const).filter(([k]) => !wide || k !== "agent");
  const agent = <div className="flex h-full min-h-0 flex-col">
    <div className="flex shrink-0 items-center gap-1 border-b border-white/[.07] p-2"><div className="min-w-0 flex-1">{conv && <ModelButton id={conv.model} onClick={() => setSheet("model")} />}</div><button className="icon-btn" aria-label={t("إعدادات النموذج", "Model settings")} disabled={!conv} onClick={() => { setParams(conv?.params ?? {}); setSheet("params"); }}><SlidersHorizontal size={19} /></button><button className="icon-btn" aria-label={t("الجلسات", "Sessions")} onClick={() => setSheet("sessions")}><History size={19} /></button><button className="icon-btn" aria-label={t("جلسة جديدة", "New session")} disabled={making} onClick={fresh}>{making ? <Spin /> : <Plus size={21} />}</button></div>
    {err ? <div className="p-4"><Problem error={err} retry={fresh} /></div> : <Thread key={conv?.id} conversation={conv} project={id} initial={first} onChanged={bump} onConversation={(x) => setConv((o) => o && { ...o, ...x })} hint={<Hint title={t("شو بدنا نبني؟", "What are we building?")} body={t("بيقرأ مشروعك، بيخطط، بيعدّل الملفات، وبيفحص الشغل. ما بيرفع شي بدون موافقتك.", "It reads your project, plans, edits files and checks its work. Nothing is pushed without you.")} picks={[t("اشرحلي بنية المشروع وشو ناقصه", "Explain this project's structure and what's missing"), t("شغّل فحص البناء وصلّح الأخطاء", "Run the build and fix the errors"), t("ضيف صفحة اشتراكات احترافية", "Add a polished subscriptions page")]} onPick={setFirst} />} />}
  </div>;
  const panel = tab === "files" ? (file ? (wide ? <FileView id={id} {...file} version={version} bump={bump} close={() => setFile(null)} /> : <FileView id={id} {...file} version={version} bump={bump} close={() => setFile(null)} />) : wide ? <Empty icon={<CodeXml size={30} />} title={t("اختار ملف", "Pick a file")} body={t("من القائمة الجانبية.", "From the list on the side.")} /> : null) : tab === "git" ? <GitPanel {...base} onProject={p.reload} /> : tab === "term" ? <TerminalPanel {...base} /> : tab === "view" ? <PreviewPanel {...base} onProject={p.reload} /> : null;
  const files = <Files id={id} base={pr.base_sha ?? ""} version={version} bump={bump} openPath={file} setOpenPath={(f) => { setFile(f); if (f) setTab("files"); }} />;
  return (
    <div className="flex h-[var(--vh,100dvh)] flex-col">
      <Bar back="/projects" title={pr.name} sub={<p dir="ltr" className="truncate text-start font-mono text-[11.5px] leading-4 text-muted">{pr.repo ? `${pr.repo} @ ${pr.branch}` : ""}</p>}><button className="icon-btn" aria-label={t("النشاط", "Activity")} onClick={() => setSheet("activity")}><Activity size={20} /></button><Link className="icon-btn" href={`/projects/${id}`} aria-label={t("إعدادات المشروع", "Project settings")}><Settings2 size={20} /></Link></Bar>
      <div className="flex min-h-0 flex-1">
        {wide && <aside className="w-[270px] shrink-0 border-e border-white/[.07]">{files}</aside>}
        <section className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div role="tablist" aria-label={t("أقسام الاستوديو", "Studio sections")} className="noscroll flex shrink-0 gap-1 overflow-x-auto border-b border-white/[.07] px-2 py-1.5">{tabs.map(([k, l, I]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => { buzz(); setTab(k); if (k === "files" && tab === "files") setFile(null); }} className={`flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl px-3 text-[13.5px] font-semibold ${tab === k ? "bg-gradient-to-b from-glow to-accent text-white" : "text-muted"}`}><I size={16} />{l}{k === "git" && p.data!.changes > 0 && <span className={`num grid h-5 min-w-5 place-items-center rounded-full px-1 text-[11px] ${tab === k ? "bg-white/25" : "bg-glow/25 text-[#ff8096]"}`}>{p.data!.changes}</span>}</button>)}</div>
          {/* the agent stays mounted while other tabs are open, so a running task is never cut */}
          {!wide && <div className={`min-h-0 flex-1 ${tab === "agent" ? "" : "hidden"}`}>{agent}</div>}
          {tab !== "agent" && <div className="min-h-0 flex-1">{!wide && tab === "files" && !file ? files : panel}</div>}
        </section>
        {wide && <aside className="w-[430px] shrink-0 border-s border-white/[.07]">{agent}</aside>}
      </div>
      {conv && <ModelSheet open={sheet === "model"} onClose={() => setSheet(null)} value={conv.model} onPick={(m) => patch({ model: m })} />}
      <Sheet open={sheet === "params"} onClose={() => setSheet(null)} title={t("إعدادات النموذج", "Model settings")} foot={<button className="btn-red w-full" onClick={() => { void patch({ params }); setSheet(null); }}>{t("احفظ", "Save")}</button>}><ParamsForm model={models.find(conv?.model)} value={params} onChange={setParams} /></Sheet>
      <Sheet open={sheet === "sessions"} onClose={() => setSheet(null)} title={t("جلسات العمل", "Sessions")}><div className="card divide-y divide-white/[.07]">{p.data.sessions.map((s) => <button key={s.id} className="row py-2" onClick={() => { setFirst(undefined); void openConv(s.id); }}><Sparkles size={17} className={s.id === conv?.id ? "text-glow" : "text-muted"} /><span className="min-w-0 flex-1"><span dir="auto" className="block truncate font-semibold">{s.title || t("جلسة جديدة", "New session")}</span><span className="text-[12.5px] text-muted">{ago(s.updated_at, ar)}</span></span></button>)}</div></Sheet>
      <Sheet open={sheet === "activity"} onClose={() => setSheet(null)} title={t("سجل النشاط", "Activity")}><ActivityList list={p.data.activity} /></Sheet>
    </div>
  );
}
export function ActivityList({ list }: { list: ProjectRes["activity"] }) {
  const { t, ar } = useT(), N: Record<string, string> = { run: t("شغّل أمر", "Ran a command"), approve: t("وافق على", "Approved"), "file.delete": t("حذف ملف", "Deleted a file"), commit: t("رفع على GitHub", "Committed"), pull: t("فتح طلب دمج", "Opened a pull request"), preview: t("شغّل معاينة", "Started a preview"), "deploy.preview": t("نشر تجريبي", "Preview deployment"), "deploy.production": t("نشر للناس", "Production deployment"), "settings.network": t("غيّر صلاحية الإنترنت", "Changed network access"), "vercel.create": t("أنشأ مشروع Vercel", "Created a Vercel project") };
  if (!list.length) return <p className="py-6 text-center text-[14px] text-muted">{t("لسا ما في نشاط.", "No activity yet.")}</p>;
  return <ul className="card divide-y divide-white/[.07]">{list.map((a) => <li key={a.id} className="px-4 py-3"><div className="flex items-baseline justify-between gap-3"><b className="text-[14.5px]">{N[a.action] ?? a.action}</b><span className="shrink-0 text-[12.5px] text-muted">{ago(a.at, ar)}</span></div><p dir="ltr" className="truncate text-start font-mono text-[12.5px] text-muted">{String(a.detail.cmd ?? a.detail.target ?? a.detail.path ?? a.detail.message ?? a.detail.url ?? a.detail.ref ?? a.detail.name ?? "")}</p></li>)}</ul>;
}
