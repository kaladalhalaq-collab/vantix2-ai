"use client";
import { useMemo } from "react";
import { structuredPatch } from "diff";
import { useT } from "./i18n";
export function counts(a: string | null, b: string | null) { let add = 0, del = 0; structuredPatch("a", "b", a ?? "", b ?? "", "", "", { context: 0 }).hunks.forEach((h) => h.lines.forEach((l) => { if (l[0] === "+") add++; else if (l[0] === "-") del++; })); return { add, del }; }
export default function Diff({ before, after, max = 600 }: { before: string | null; after: string | null; max?: number }) {
  const { t } = useT(), hunks = useMemo(() => structuredPatch("a", "b", before ?? "", after ?? "", "", "", { context: 3 }).hunks, [before, after]); let shown = 0;
  if (!hunks.length) return <p className="p-3 text-[13px] text-muted">{t("ما في فرق بالنص.", "No text difference.")}</p>;
  return <div dir="ltr" className="xscroll text-left font-mono text-[12.5px] leading-[1.7]"><div className="codebox-in min-w-max">{hunks.map((h, i) => { let o = h.oldStart, n = h.newStart; return <div key={i}><p className="bg-white/[.04] px-3 text-muted">@@ {h.oldStart} → {h.newStart}</p>{h.lines.map((l, j) => { if (l[0] === "\\" || shown++ > max) return null; const k = l[0], a = k === "+" ? "" : o++, b = k === "-" ? "" : n++; return <div key={j} className={`flex ${k === "+" ? "bg-good/[.13]" : k === "-" ? "bg-glow/[.15]" : ""}`}><span className="w-9 shrink-0 select-none pe-2 text-right text-[#5d6472]">{a}</span><span className="w-9 shrink-0 select-none pe-2 text-right text-[#5d6472]">{b}</span><span className={`w-4 shrink-0 select-none ${k === "+" ? "text-good" : k === "-" ? "text-glow" : ""}`}>{k}</span><span className="codebox-line min-w-0 whitespace-pre pe-4">{l.slice(1)}</span></div>; })}</div>; })}{shown > max && <p className="px-3 py-2 text-muted">{t("الباقي مخفي لأنه طويل.", "The rest is hidden because it's long.")}</p>}</div></div>;
}
