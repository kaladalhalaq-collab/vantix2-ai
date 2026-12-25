"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { FileCode2, FolderClosed, GitBranch, Plus, Search, Triangle } from "lucide-react";
import { api, useApi } from "@/components/api";
import { ago, useT } from "@/components/i18n";
import { Empty, Field, Problem, Rows, Seg, Sheet, Spin, useUi } from "@/components/ui";
import { Page } from "@/components/Shell";
import RepoList, { type ProjectRow } from "@/components/RepoList";
function Projects() {
  const { t, ar } = useT(), { toast } = useUi(), nav = useRouter(), sp = useSearchParams(), { data, error, reload } = useApi<{ projects: ProjectRow[] }>("/api/projects"), [q, setQ] = useState(""), [open, setOpen] = useState(false), [mode, setMode] = useState<"import" | "repo" | "blank">("import"), [name, setName] = useState(""), [desc, setDesc] = useState(""), [busy, setBusy] = useState("");
  useEffect(() => { if (sp.has("new")) { setOpen(true); nav.replace("/projects"); } }, [sp, nav]);
  const make = async (b: object, tag: string) => { setBusy(tag); try { const r = await api<{ id: string }>("/api/projects", { body: b }); nav.push(`/studio/${r.id}`); } catch (e) { toast.err(e); setBusy(""); } };
  const list = data?.projects.filter((p) => `${p.name} ${p.repo ?? ""}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Page title={t("مشاريعي", "My projects")} action={<button className="btn-red" onClick={() => setOpen(true)}><Plus size={18} />{t("مشروع جديد", "New project")}</button>}>
      <div className="relative mb-4"><Search size={19} className="absolute start-4 top-1/2 -translate-y-1/2 text-muted" /><input className="field ps-12" type="search" placeholder={t("ابحث بمشاريعك", "Search your projects")} aria-label={t("بحث", "Search")} value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {error && !data ? <Problem error={error} retry={reload} /> : !list ? <Rows n={4} h={116} /> : !list.length ? <Empty icon={<FolderClosed size={32} />} title={q ? t("ما في نتائج", "No results") : t("ما عندك مشاريع لسا", "No projects yet")} body={q ? undefined : t("استورد مستودع من GitHub، أو أنشئ واحد جديد.", "Import a repository from GitHub or create a new one.")} /> : (
        <div className="space-y-3">{list.map((p) => <div key={p.id} className="card p-4"><Link href={`/projects/${p.id}`} className="flex items-start gap-3.5"><span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl border border-glow/25 bg-gradient-to-br from-glow/30 to-transparent text-[22px] font-extrabold uppercase">{[...p.name][0]}</span><span className="min-w-0 flex-1"><b className="block truncate text-[17px]">{p.name}</b>{p.description && <span dir="auto" className="line-clamp-1 text-[13.5px] text-muted">{p.description}</span>}<span className="mt-1.5 flex flex-wrap items-center gap-2">{p.repo ? <span dir="ltr" className="chip max-w-full bg-white/[.07] text-[#c4c8d1]"><GitBranch size={12} className="shrink-0" /><span className="truncate">{p.branch}</span></span> : <span className="chip bg-white/[.07] text-muted">{t("بدون مستودع", "No repository")}</span>}{p.vercel && <span dir="ltr" className="chip bg-white/[.07] text-[#c4c8d1]"><Triangle size={10} fill="currentColor" />{p.vercel.name}</span>}{p.changes > 0 && <span className="chip bg-warn/15 text-warn">{t(`${p.changes} تعديل مش مرفوع`, `${p.changes} uncommitted`)}</span>}</span></span></Link><div className="mt-3 flex items-center justify-between border-t border-white/[.07] pt-2"><span className="text-[13px] text-muted">{ago(p.updated_at, ar)}</span><Link href={`/studio/${p.id}`} className="flex min-h-[44px] items-center text-[14.5px] font-bold text-[#ff8096]">{t("افتح بالاستوديو", "Open in Studio")}</Link></div></div>)}</div>)}
      <Sheet open={open} onClose={() => setOpen(false)} title={t("مشروع جديد", "New project")} tall>
        <div className="mb-4"><Seg<"import" | "repo" | "blank"> label={t("طريقة البدء", "How to start")} value={mode} onChange={setMode} items={[["import", t("استيراد", "Import")], ["repo", t("مستودع جديد", "New repo")], ["blank", t("فاضي", "Blank")]]} /></div>
        {mode === "import" ? <RepoList busy={busy} onPick={(r) => make({ mode: "import", repo: r }, r)} /> : <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void make({ mode, name, description: desc }, mode); }}><Field label={t("الاسم", "Name")} hint={mode === "repo" ? t("بينعمل مستودع خاص بهالاسم على حسابك بـ GitHub. أحرف إنجليزية وأرقام و -.", "Creates a private GitHub repository with this name: letters, digits and -.") : t("بتقدر تربطه بمستودع بعدين.", "You can link a repository later.")}><input className="field" dir={mode === "repo" ? "ltr" : "auto"} required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></Field><Field label={t("وصف قصير", "Short description")}><textarea className="field min-h-[90px]" dir="auto" maxLength={600} value={desc} onChange={(e) => setDesc(e.target.value)} /></Field><button className="btn-red w-full" disabled={!!busy || !name.trim()}>{busy ? <Spin /> : <FileCode2 size={18} />}{t("أنشئ المشروع", "Create project")}</button></form>}
      </Sheet>
    </Page>
  );
}
export default function P() { return <Suspense><Projects /></Suspense>; }
