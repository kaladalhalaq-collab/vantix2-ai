"use client";
import Link from "next/link";
import { CodeXml, GitBranch, Plus } from "lucide-react";
import { useApi } from "@/components/api";
import { ago, useT } from "@/components/i18n";
import { Empty, Problem, Rows } from "@/components/ui";
import { Page } from "@/components/Shell";
import type { ProjectRow } from "@/components/RepoList";
export default function Pick() {
  const { t, ar } = useT(), { data, error, reload } = useApi<{ projects: ProjectRow[] }>("/api/projects"), add = <Link href="/projects?new=1" className="btn-red"><Plus size={18} />{t("مشروع", "Project")}</Link>;
  return <Page title={t("استوديو التطوير", "Developer Studio")} action={!!data?.projects.length && add}>{error && !data ? <Problem error={error} retry={reload} /> : !data ? <Rows n={4} /> : !data.projects.length ? <Empty icon={<CodeXml size={32} />} title={t("افتح مشروع وابدأ البرمجة", "Open a project and start building")} body={t("استورد مستودع من GitHub أو ابدأ من الصفر.", "Import a GitHub repository or start from scratch.")} action={add} /> : <div className="space-y-3">{data.projects.map((p) => <Link key={p.id} href={`/studio/${p.id}`} className="card flex items-center gap-3.5 p-4 transition-transform active:scale-[.985]"><span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-glow/15 text-glow"><CodeXml size={23} /></span><span className="min-w-0 flex-1"><b className="block truncate text-[16px]">{p.name}</b><span className="flex items-center gap-2 text-[13px] text-muted"><span dir="ltr" className="flex min-w-0 items-center gap-1"><GitBranch size={13} className="shrink-0" /><span className="truncate">{p.repo ? p.branch : t("بدون مستودع", "no repository")}</span></span><span className="shrink-0">{ago(p.updated_at, ar)}</span></span></span>{p.changes > 0 && <span className="chip bg-warn/15 text-warn">{t(`${p.changes} تعديل`, `${p.changes} edits`)}</span>}</Link>)}</div>}</Page>;
}
