"use client";
import { useState } from "react";
import { FolderGit2, Lock } from "lucide-react";
import { useApi } from "./api";
import { ago, useT } from "./i18n";
import { Problem, Rows, Spin } from "./ui";
export type ProjectRow = { id: string; name: string; description: string; repo: string | null; branch: string; vercel: { name: string } | null; updated_at: string; changes: number };
type RepoRow = { id: number; name: string; private: boolean; description: string | null; language: string | null; pushedAt: string; push: boolean };
export default function RepoList({ onPick, busy }: { onPick(r: string): void; busy: string }) {
  const { t, ar } = useT(), { data, error, reload } = useApi<{ repos: RepoRow[] }>("/api/github"), [q, setQ] = useState("");
  if (error && !data) return <Problem error={error} retry={reload} />; if (!data) return <Rows n={5} h={58} />;
  const list = data.repos.filter((r) => r.name.toLowerCase().includes(q.trim().toLowerCase()));
  return <div className="space-y-3"><input className="field" type="search" placeholder={t("ابحث بالمستودعات", "Search repositories")} aria-label={t("بحث", "Search")} value={q} onChange={(e) => setQ(e.target.value)} />{list.length ? <div className="card divide-y divide-white/[.07]">{list.slice(0, 80).map((r) => <button key={r.id} className="row py-2.5" disabled={!!busy} onClick={() => onPick(r.name)}><FolderGit2 size={19} className="shrink-0 text-glow" /><span className="min-w-0 flex-1"><span dir="ltr" className="block truncate text-start font-mono text-[14px]">{r.name}</span><span className="block truncate text-[12.5px] text-muted">{r.language && <><bdi>{r.language}</bdi>, </>}<bdi>{ago(r.pushedAt, ar)}</bdi>{!r.push && ` ${t("(قراءة بس)", "(read only)")}`}</span></span>{busy === r.name ? <Spin /> : r.private && <Lock size={15} className="text-muted" />}</button>)}</div> : <p className="py-6 text-center text-muted">{t("ما في نتائج", "No results")}</p>}<details className="card group px-4"><summary className="flex min-h-[54px] cursor-pointer items-center font-semibold">{t("مستودعك مش ظاهر؟", "Repository missing?")}</summary><div className="space-y-3 pb-4 text-[14px] leading-7 text-[#c4c8d1]"><p>{t("التوكن بيشوف بس المستودعات اللي سمحتله فيها. افتح إعداداته، ومن Repository access ضيف المستودع، واحفظ. التوكن نفسه ما بيتغير.", "The token only sees repositories you gave it. Open its settings, add the repository under Repository access, and save. The token itself stays the same.")}</p><a className="btn-soft w-full" target="_blank" rel="noreferrer" href="https://github.com/settings/personal-access-tokens">{t("افتح إعدادات التوكن", "Open token settings")}</a><button className="btn-soft w-full" onClick={() => void reload()}>{t("حدّث القائمة", "Refresh the list")}</button></div></details></div>;
}
