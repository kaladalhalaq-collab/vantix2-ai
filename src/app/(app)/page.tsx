"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, ArrowRight, ChevronDown, CodeXml, FileText, FolderClosed, GitBranch, GitFork, MessageCircle, SquarePen, Triangle } from "lucide-react";
import { api, useApi } from "@/components/api";
import { ago, compact, useT } from "@/components/i18n";
import { buzz, Mark, Rows, Spin, useUi, Word } from "@/components/ui";
import { InstallCard } from "@/components/Install";
import { Glyph, ModelSheet, useModels } from "@/components/Models";
import type { Conversation } from "@/lib/engine";
type Prj = { id: string; name: string; repo: string | null; branch: string; changes: number; updated_at: string };
type Conn = { connections: { provider: string; meta: { login?: string } }[]; ai: { ok: boolean; models: number } };
export default function Home() {
  const { t, ar } = useT(), { toast } = useUi(), nav = useRouter(), models = useModels(), [q, setQ] = useState(""), [pick, setPick] = useState(false), [chosen, setChosen] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const conv = useApi<{ conversations: Conversation[] }>("/api/conversations"), prj = useApi<{ projects: Prj[] }>("/api/projects"), con = useApi<Conn>("/api/connections"), me = useApi<{ me: { name: string }; today: { used: number; limit: number | null } }>("/api/me");
  const model = chosen ?? models.data?.selected ?? "", m = models.find(model), Go = ar ? ArrowLeft : ArrowRight, H = ({ children, href }: { children: string; href: string }) => <div className="mb-3 mt-8 flex items-center justify-between"><h2 className="text-[17px] font-bold">{children}</h2><Link href={href} className="flex min-h-[44px] items-center text-[14px] font-semibold text-muted">{t("الكل", "All")}</Link></div>;
  const start = async (text?: string) => { if (busy) return; setBusy(true); buzz(); try { const r = await api<{ conversation: Conversation }>("/api/conversations", { body: { model } }); if (text) sessionStorage.setItem(`nx:${r.conversation.id}`, text); nav.push(`/chat/${r.conversation.id}`); } catch (e) { toast.err(e); setBusy(false); } };
  const linked = (p: string) => con.data?.connections.find((c) => c.provider === p);
  return (
    <div className="relative overflow-hidden pb-[calc(var(--tab)+24px)] md:pb-12">
      {/* the horizon: a dark planet with a crimson dawn */}
      <div className="stars pointer-events-none absolute inset-x-0 top-0 h-[470px] overflow-hidden" style={{ maskImage: "linear-gradient(#000 62%, transparent)", WebkitMaskImage: "linear-gradient(#000 62%, transparent)" }} aria-hidden><div className="absolute left-1/2 top-[262px] h-[900px] w-[900px] -translate-x-1/2 rounded-full md:h-[1500px] md:w-[1500px]" style={{ background: "radial-gradient(60% 40% at 50% 2%, #2a0a12 0%, #0a070a 45%, #040507 70%)", boxShadow: "inset 0 3px 5px -1px #ffd4db, inset 0 14px 34px -8px #E52C4B, 0 -10px 46px 2px rgba(229,44,75,.55), 0 -44px 120px 10px rgba(197,30,58,.3)" }} /></div>
      <div className="relative mx-auto max-w-3xl px-4 md:px-8" style={{ paddingTop: "calc(var(--top) + 34px)" }}>
        <div className="flex flex-col items-center"><Mark size={132} id="hero" /><Word className="text-[36px] leading-tight" /><p className="mt-1 text-[14px] text-[#c4c8d1]">{me.data?.me.name ? t(`أهلاً ${me.data.me.name}`, `Welcome, ${me.data.me.name}`) : t("عالمك الذكي للتطوير", "Your intelligent development world")}</p></div>
        <form className="card mt-9 border-glow/30 p-2 ps-4 backdrop-blur-xl" onSubmit={(e) => { e.preventDefault(); if (q.trim()) void start(q.trim()); }}>
          <label htmlFor="ask" className="block pt-2 text-[16px] font-bold">{t("شو بدك تنجز اليوم؟", "What do you want to get done today?")}</label>
          <div className="flex items-center gap-2"><input id="ask" dir="auto" className="min-h-[50px] min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted" placeholder={t("اسأل أي شي", "Ask anything")} value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" /><button className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-gradient-to-b from-glow to-accent shadow-red transition active:scale-90 disabled:opacity-50" disabled={!q.trim() || busy} aria-label={t("ابعت", "Send")}>{busy ? <Spin /> : <Go size={21} />}</button></div>
        </form>
        <button className="card mt-3 flex min-h-[54px] w-full items-center gap-3 px-4" onClick={() => setPick(true)}><Glyph line={m?.line} size={24} /><span dir="ltr" className="flex-1 truncate text-start font-semibold">{m?.name ?? (models.error ? t("اختار نموذج", "Choose a model") : "…")}</span><ChevronDown size={19} className="text-muted" /></button>
        <div className="mt-3 grid grid-cols-4 gap-2.5">{([[t("محادثة", "New chat"), SquarePen, () => void start()], [t("ملفات", "Files"), FileText, () => void start()], [t("برمجة", "Code"), CodeXml, () => nav.push("/studio")], [t("مشاريع", "Projects"), FolderClosed, () => nav.push("/projects")]] as const).map(([l, I, f]) => <button key={l} className="card flex min-h-[80px] flex-col items-center justify-center gap-2 text-[13px] font-semibold active:scale-[.96]" onClick={f}><I size={22} className="text-glow" />{l}</button>)}</div>

        <InstallCard />
        <H href="/connect">{t("الخدمات", "Services")}</H>
        <div className="card divide-y divide-white/[.07]">{([["Claude API", con.data?.ai.ok, con.data?.ai.ok ? t(`${con.data.ai.models} نموذج`, `${con.data.ai.models} models`) : "", <Glyph key="g" line="opus" size={20} />], ["GitHub", !!linked("github"), linked("github")?.meta.login, <GitFork key="h" size={20} />], ["Vercel", !!linked("vercel"), linked("vercel")?.meta.login, <Triangle key="v" size={18} fill="currentColor" />]] as const).map(([n, on, d, i]) => <Link key={n} href="/connect" className="row"><span className="grid w-6 place-items-center">{i}</span><span dir="ltr" className="font-semibold">{n}</span><span dir="ltr" className="flex-1 truncate text-end text-[13px] text-muted">{d}</span>{con.data && <span className={`chip ${on ? "bg-good/15 text-good" : "bg-white/[.08] text-muted"}`}>{on ? t("متصل", "Connected") : t("مش مربوط", "Not connected")}</span>}</Link>)}</div>

        <H href="/projects">{t("مشاريعك", "Your projects")}</H>
        {!prj.data ? <Rows n={2} h={64} /> : prj.data.projects.length ? <div className="card divide-y divide-white/[.07]">{prj.data.projects.slice(0, 3).map((p) => <Link key={p.id} href={`/studio/${p.id}`} className="row py-2.5"><CodeXml size={20} className="text-glow" /><span className="min-w-0 flex-1"><b className="block truncate text-[15px]">{p.name}</b><span dir="ltr" className="flex items-center gap-1 truncate text-[12.5px] text-muted"><GitBranch size={12} />{p.branch}</span></span>{p.changes > 0 && <span className="chip bg-warn/15 text-warn">{t(`${p.changes} تعديل`, `${p.changes} edits`)}</span>}</Link>)}</div> : <Link href="/projects?new=1" className="card flex min-h-[64px] items-center gap-3 px-4 font-semibold"><FolderClosed size={21} className="text-glow" />{t("ابدأ أول مشروع", "Start your first project")}</Link>}

        <H href="/chat">{t("آخر المحادثات", "Recent chats")}</H>
        {!conv.data ? <Rows n={2} h={56} /> : conv.data.conversations.length ? <div className="card divide-y divide-white/[.07]">{conv.data.conversations.slice(0, 4).map((c) => <Link key={c.id} href={`/chat/${c.id}`} className="row"><MessageCircle size={19} className="text-muted" /><span dir="auto" className="min-w-0 flex-1 truncate font-semibold">{c.title || t("محادثة جديدة", "New chat")}</span><span className="shrink-0 text-[12.5px] text-muted">{ago(c.updated_at, ar)}</span></Link>)}</div> : <p className="text-[14px] text-muted">{t("لسا ما في محادثات.", "No chats yet.")}</p>}

        {me.data && <Link href="/settings" className="card mt-8 block p-4"><div className="flex items-baseline justify-between"><span className="font-semibold">{t("استهلاك اليوم", "Used today")}</span><span className="num text-[14px] text-muted">{compact(me.data.today.used)}{me.data.today.limit !== null ? ` / ${compact(me.data.today.limit)}` : ""} {t("توكن", "tokens")}</span></div>{me.data.today.limit !== null && <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-glow" style={{ width: `${Math.min(100, (100 * me.data.today.used) / Math.max(1, me.data.today.limit))}%` }} /></div>}</Link>}
      </div>
      <ModelSheet open={pick} onClose={() => setPick(false)} value={model} onPick={setChosen} />
    </div>
  );
}
