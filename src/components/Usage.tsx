"use client";
import { useMemo } from "react";
import { compact, useT, plainModel } from "./i18n";
export type Day = { day: string; model: string; input: number; output: number; cached: number; calls: number };
export default function Usage({ days }: { days: Day[] }) {
  const { t } = useT(), { by, models, max } = useMemo(() => { const by = new Map<string, number>(), models = new Map<string, number>(); days.forEach((d) => { const n = Number(d.input) + Number(d.output); by.set(d.day, (by.get(d.day) ?? 0) + n); models.set(d.model, (models.get(d.model) ?? 0) + n); }); return { by, models: [...models].sort((a, b) => b[1] - a[1]), max: Math.max(1, ...by.values()) }; }, [days]);
  const list = Array.from({ length: 14 }, (_, i) => new Date(Date.now() - (13 - i) * 86_400_000).toISOString().slice(0, 10));
  if (!days.length) return <p className="text-[14px] text-muted">{t("ما في استهلاك لسا.", "No usage yet.")}</p>;
  return <div className="space-y-4"><div dir="ltr" className="flex h-28 items-end gap-[3px]" role="img" aria-label={t("التوكن باليوم لآخر 14 يوم", "Tokens a day over 14 days")}>{list.map((d) => { const n = by.get(d) ?? 0; return <div key={d} className="flex h-full flex-1 flex-col justify-end gap-1" title={`${d}: ${n.toLocaleString("en")}`}><div className="rounded-t-[4px] bg-glow" style={{ height: `${(n / max) * 100}%`, minHeight: n ? 3 : 0 }} /><span className="text-center text-[10px] text-muted">{Number(d.slice(8))}</span></div>; })}</div><ul className="space-y-1.5 text-[13.5px]">{models.slice(0, 6).map(([m, n]) => <li key={m} className="flex justify-between gap-3"><span dir="ltr" className="truncate font-mono text-[12.5px] text-[#c4c8d1]">{plainModel(m)}</span><span className="num">{compact(n)}</span></li>)}</ul><p className="text-[12.5px] leading-6 text-muted">{t("بالتوكن. التكلفة الفعلية بتشوفها بحساب المزوّد.", "In tokens. Your Anthropic account shows the actual cost.")}</p></div>;
}
