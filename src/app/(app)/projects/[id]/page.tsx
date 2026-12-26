"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useEffect, useState } from "react";
import { CodeXml, FolderGit2, Sparkles, Trash2, Triangle, Unlink } from "lucide-react";
import { api, useApi } from "@/components/api";
import { ago, useT } from "@/components/i18n";
import { Field, Problem, Rows, Sheet, Spin, Switch, useUi } from "@/components/ui";
import { Page } from "@/components/Shell";
import { ActivityList, type ProjectRes } from "@/components/studio/Studio";
import RepoList from "@/components/RepoList";
import type { VProject } from "@/lib/vercel";
export default function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params), { t, ar } = useT(), { toast, ask } = useUi(), nav = useRouter(), { data, error, reload } = useApi<ProjectRes>(`/api/projects/${id}`), [f, setF] = useState({ name: "", description: "", instructions: "", devCommand: "", openNetwork: false }), [busy, setBusy] = useState(""), [pick, setPick] = useState<"repo" | "vercel" | null>(null), p = data?.project;
  const stamp = p?.updated_at; useEffect(() => { if (p) setF({ name: p.name, description: p.description, instructions: p.settings.instructions ?? "", devCommand: p.settings.devCommand ?? "", openNetwork: !!p.settings.openNetwork }); /* eslint-disable-next-line */ }, [stamp]);
  if (error && !data) return <Page title={t("المشروع", "Project")}><Problem error={error} retry={reload} /></Page>; if (!p || !data) return <Page title=" "><Rows /></Page>;
  const patch = async (b: object, tag: string, ok: string) => { setBusy(tag); try { await api(`/api/projects/${id}`, { method: "PATCH", body: b }); await reload(); toast.ok(ok); setPick(null); } catch (e) { toast.err(e); } setBusy(""); };
  const H = ({ children }: { children: string }) => <h2 className="mb-3 mt-8 text-[17px] font-bold">{children}</h2>;
  return (
    <Page title={p.name} action={<Link href={`/studio/${id}`} className="btn-red"><CodeXml size={18} />{t("الاستوديو", "Studio")}</Link>}>
      {p.description && <p dir="auto" className="text-[15px] leading-7 text-[#c4c8d1]">{p.description}</p>}
      <H>{t("الربط", "Connections")}</H>
      <div className="card divide-y divide-white/[.07]">
        <button className="row py-2.5" disabled={!!p.repo} onClick={() => setPick("repo")}><FolderGit2 size={20} /><span className="min-w-0 flex-1"><b className="block text-[15px]">GitHub</b><span dir="ltr" className="block truncate text-start text-[13px] text-muted">{p.repo ? `${p.repo} @ ${p.branch}` : t("اختار مستودع", "Choose a repository")}</span></span>{p.repo && <span className="chip bg-good/15 text-good">{t("مربوط", "Linked")}</span>}</button>
        <div className="flex items-center"><button className="row min-w-0 flex-1 py-2.5" onClick={() => setPick("vercel")}><Triangle size={18} fill="currentColor" /><span className="min-w-0 flex-1"><b className="block text-[15px]">Vercel</b><span dir="ltr" className="block truncate text-start text-[13px] text-muted">{p.vercel?.name ?? t("اختار مشروع", "Choose a project")}</span></span>{p.vercel && <span className="chip bg-good/15 text-good">{t("مربوط", "Linked")}</span>}</button>{p.vercel && <button className="icon-btn text-muted" aria-label={t("فك ربط Vercel", "Unlink Vercel")} onClick={() => patch({ vercel: null }, "un", t("انفك الربط", "Unlinked"))}><Unlink size={18} /></button>}</div>
      </div>
      <H>{t("جلسات العمل", "Sessions")}</H>
      {data.sessions.length ? <div className="card divide-y divide-white/[.07]">{data.sessions.slice(0, 6).map((s) => <Link key={s.id} href={`/studio/${id}`} className="row"><Sparkles size={17} className="text-glow" /><span dir="auto" className="min-w-0 flex-1 truncate">{s.title || t("جلسة جديدة", "New session")}</span><span className="text-[12.5px] text-muted">{ago(s.updated_at, ar)}</span></Link>)}</div> : <p className="text-[14px] text-muted">{t("لسا ما في جلسات.", "No sessions yet.")}</p>}
      <H>{t("الإعدادات", "Settings")}</H>
      <form className="card space-y-4 p-4" onSubmit={(e) => { e.preventDefault(); void patch({ name: f.name, description: f.description, settings: { instructions: f.instructions, devCommand: f.devCommand, openNetwork: f.openNetwork } }, "save", t("انحفظ", "Saved")); }}>
        <Field label={t("الاسم", "Name")}><input className="field" dir="auto" required maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label={t("الوصف", "Description")}><textarea className="field min-h-[80px]" dir="auto" maxLength={600} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <Field label={t("تعليمات للمساعد", "Instructions for the agent")} hint={t("بيقرأها مع كل طلب بهالمشروع.", "It reads these with every request in this project.")}><textarea className="field min-h-[120px]" dir="auto" maxLength={6000} value={f.instructions} onChange={(e) => setF({ ...f, instructions: e.target.value })} /></Field>
        <Field label={t("أمر تشغيل المعاينة", "Preview command")} hint={t("اتركه فاضي للتلقائي.", "Leave empty for automatic.")}><input className="field text-left font-mono" dir="ltr" maxLength={200} placeholder="npm run dev" value={f.devCommand} onChange={(e) => setF({ ...f, devCommand: e.target.value })} autoCapitalize="off" /></Field>
        <Switch on={f.openNetwork} onChange={(v) => setF({ ...f, openNetwork: v })} label={t("إنترنت كامل لبيئة التشغيل", "Full internet in the run environment")} sub={t("مطفي أأمن: بيوصل بس لمواقع الحزم وGitHub.", "Off is safer: only package registries and GitHub.")} />
        <button className="btn-red w-full" disabled={!!busy}>{busy === "save" && <Spin />}{t("احفظ", "Save")}</button>
      </form>
      <H>{t("سجل النشاط", "Activity")}</H><ActivityList list={data.activity} />
      <button className="btn-line mt-8 w-full" onClick={async () => { if (!(await ask({ title: t("شيل المشروع من التطبيق؟", "Remove from the app?"), body: t("بتنحذف جلساته وتعديلاته اللي مش مرفوعة. المستودع على GitHub والموقع على Vercel ما بينمسوا.", "Its sessions and uncommitted edits are deleted. The GitHub repository and the Vercel site aren't touched."), yes: t("شيله", "Remove"), danger: true }))) return; try { await api(`/api/projects/${id}`, { method: "DELETE" }); nav.replace("/projects"); } catch (e) { toast.err(e); } }}><Trash2 size={18} />{t("شيل المشروع", "Remove project")}</button>
      <Sheet open={pick === "repo"} onClose={() => setPick(null)} title={t("اختار مستودع", "Choose a repository")} tall><RepoList busy={busy} onPick={(r) => patch({ repo: r }, r, t("انربط المستودع", "Repository linked"))} /></Sheet>
      <Sheet open={pick === "vercel"} onClose={() => setPick(null)} title={t("اختار مشروع Vercel", "Choose a Vercel project")} tall>{pick === "vercel" && <VercelList repo={p.repo} busy={busy} onPick={(v) => patch({ vercel: { projectId: v.id, teamId: v.teamId, name: v.name } }, v.id, t("انربط Vercel", "Vercel linked"))} onNew={async () => { if (!(await ask({ title: t("مشروع Vercel جديد؟", "Create a Vercel project?"), body: t(`بينربط بـ ${p.repo}، وممكن يبدأ نشر تلقائي.`, `Linked to ${p.repo}. It may start deploying automatically.`), yes: t("أنشئه", "Create") }))) return; setBusy("new"); try { await api(`/api/projects/${id}/deploys`, { body: { action: "create", confirm: true } }); await reload(); setPick(null); toast.ok(t("انعمل المشروع على Vercel", "Vercel project created")); } catch (e) { toast.err(e); } setBusy(""); }} />}</Sheet>
    </Page>
  );
}
function VercelList({ repo, busy, onPick, onNew }: { repo: string | null; busy: string; onPick(v: VProject): void; onNew(): void }) {
  const { t } = useT(), { data, error, reload } = useApi<{ projects: VProject[] }>("/api/vercel");
  if (error && !data) return <Problem error={error} retry={reload} />; if (!data) return <Rows n={4} h={56} />;
  const list = [...data.projects].sort((a, b) => Number(b.repo === repo) - Number(a.repo === repo));
  return <div className="space-y-3">{repo && <button className="btn-soft w-full" disabled={!!busy} onClick={onNew}>{busy === "new" && <Spin />}{t("أنشئ مشروع Vercel جديد لهالمستودع", "Create a Vercel project for this repository")}</button>}<div className="card divide-y divide-white/[.07]">{list.map((v) => <button key={v.id} className="row py-2.5" disabled={!!busy} onClick={() => onPick(v)}><Triangle size={16} fill="currentColor" className="shrink-0" /><span className="min-w-0 flex-1"><span dir="ltr" className="block truncate text-start font-semibold">{v.name}</span><span dir="ltr" className="block truncate text-start text-[12.5px] text-muted">{v.repo ?? v.framework ?? ""}</span></span>{busy === v.id ? <Spin /> : v.repo && v.repo === repo && <span className="chip bg-good/15 text-good">{t("نفس المستودع", "Same repo")}</span>}</button>)}</div></div>;
}
