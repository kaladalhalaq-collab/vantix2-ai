"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronDown, FileText, Gauge, Image as Img, Info, Plug, Sparkle } from "lucide-react";
import { useApi } from "./api";
import { compact, plainModel, useT } from "./i18n";
import { buzz, Problem, Rows, Seg, Sheet } from "./ui";
import type { ModelInfo, Params } from "@/lib/ai/types";
export type ModelsRes = { models: ModelInfo[]; selected: string };
const TINT: Record<string, string> = { opus: "#E52C4B", sonnet: "#F0935A", haiku: "#E8C268", fable: "#9BB7FF", mythos: "#C7A2FF" };
/** Our own glyph per model line (not a provider's logo). */
export const Glyph = ({ line, size = 22 }: { line: string | null | undefined; size?: number }) => { const c = TINT[line ?? ""] ?? "#c4c8d1"; return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden><path d="M12 2.5 20.5 7.3v9.4L12 21.5 3.5 16.7V7.3L12 2.5Z" stroke={c} strokeWidth="1.6" /><path d="M12 7.2 16 9.6v4.8l-4 2.4-4-2.4V9.6l4-2.4Z" fill={c} /></svg>; };
export function useModels() { const r = useApi<ModelsRes>("/api/models"); return { ...r, find: (id?: string) => r.data?.models.find((m) => m.id === id) }; }
export function ModelButton({ id, onClick }: { id: string; onClick(): void }) { const { find } = useModels(), m = find(id); return <button onClick={onClick} className="flex h-11 min-w-0 max-w-full items-center gap-2 rounded-2xl border border-white/[.08] bg-white/[.05] px-3 active:scale-[.98]"><Glyph line={m?.line} size={20} /><span dir="ltr" className="truncate text-[14px] font-semibold">{m?.name ?? plainModel(id)}</span><ChevronDown size={16} className="shrink-0 text-muted" /></button>; }
export function ModelSheet({ open, onClose, value, onPick }: { open: boolean; onClose(): void; value: string; onPick(id: string): void | Promise<void> }) {
  const { t } = useT(), { data, error, reload } = useModels(), [sel, setSel] = useState(value), [info, setInfo] = useState(false), [old, setOld] = useState(false), [from, setFrom] = useState(""), [q, setQ] = useState("");
  useEffect(() => { if (open) { setSel(value); setInfo(false); setQ(""); } }, [open, value]);
  const every = data?.models ?? [], places = [...new Set(every.map((m) => m.from ?? ""))], home = every.find((m) => m.id === value)?.from ?? "";
  useEffect(() => { if (open) setFrom(home); }, [open, home]);
  const about: Record<string, string> = { opus: t("الأقوى بالتفكير والمهام الصعبة", "Strongest reasoning for hard work"), sonnet: t("متوازن: قوي وسريع", "Balanced: capable and quick"), haiku: t("الأسرع والأخف", "Fastest and lightest"), fable: t("أعلى قدرة متاحة للعموم", "Highest generally available capability"), mythos: t("وصول محدود", "Limited access") };
  // newest of each line first; the rest behind one tap
  const seen = new Set<string>(), place = places.includes(from) ? from : places[0] ?? "", all = every.filter((m) => (m.from ?? "") === place), hit = q.trim().toLowerCase(), top = all.filter((m) => m.lifecycle === "active" && m.line && !seen.has(m.line) && seen.add(m.line)), rest = all.filter((m) => !top.includes(m)), list = place ? all.filter((m) => !hit || `${m.name} ${m.id}`.toLowerCase().includes(hit)).slice(0, 60) : old || !top.length ? [...top, ...rest] : [...top, ...rest.filter((m) => m.id === value)], cur = every.find((m) => m.id === sel);
  return (
    <Sheet open={open} onClose={onClose} title={t("اختار النموذج", "Choose a model")} tall foot={<button className="btn-red w-full" disabled={!cur} onClick={() => { buzz(); void onPick(sel); onClose(); }}>{t("أكّد الاختيار", "Use this model")}</button>}>
      {error && !data ? <Problem error={error} retry={reload} /> : !data ? <Rows n={4} h={104} /> : (
        <div className="space-y-3">
          {places.length > 1 && <Seg<string> label={t("المزوّد", "Provider")} value={place} onChange={setFrom} items={places.map((p) => [p, p || "Claude"])} />}
          {place && all.length > 8 && <input className="field" type="search" dir="auto" placeholder={t(`ابحث بـ ${all.length} نموذج`, `Search ${all.length} models`)} aria-label={t("بحث", "Search")} value={q} onChange={(e) => setQ(e.target.value)} />}
          <div className="space-y-3" role="radiogroup" aria-label={t("النماذج", "Models")}>
          {list.map((m) => { const on = m.id === sel; return (
            <button key={m.id} role="radio" aria-checked={on} onClick={() => { buzz(); setSel(m.id); }} className={`card flex w-full items-center gap-4 p-4 text-start transition-transform active:scale-[.985] ${on ? "card-on" : ""}`}>
              <Glyph line={m.line} size={38} />
              <span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-2"><b dir="ltr" className="text-[16px]">{m.name}</b>{m.lifecycle !== "active" && <span className="chip bg-warn/15 text-warn">{t("قريب ينتهي", "Retiring")}</span>}</span>{m.line && about[m.line] && <span className="block text-[13px] leading-6 text-muted">{about[m.line]}</span>}<span dir="ltr" className="mt-0.5 block truncate text-start font-mono text-[12px] text-[#7f8593]">{plainModel(m.id)}</span>{m.price && <span className="mt-0.5 block text-[12.5px] text-[#b9bec9]">{t("السعر لكل مليون توكن", "Per million tokens")}: <span dir="ltr" className="num">${m.price.in} / ${m.price.out}</span></span>}</span>
            </button>); })}
          </div>
          {place && !list.length && <p className="py-4 text-center text-[14px] text-muted">{t("ما في نموذج بهالاسم.", "No model by that name.")}</p>}
          {!place && <Link href="/connect" className="btn-line w-full" onClick={onClose}><Plug size={17} />{t("اربط نماذج من مزوّد تاني", "Connect models from another provider")}</Link>}
          {!place && rest.length > 0 && !old && <button className="btn-soft w-full" onClick={() => setOld(true)}>{t(`كل النماذج (${all.length})`, `All models (${all.length})`)}</button>}
          {cur && <div className="card"><button className="row" aria-expanded={info} onClick={() => setInfo(!info)}><Info size={19} className="text-muted" /><span className="flex-1 font-semibold">{t("معلومات النموذج", "Model details")}</span><ChevronDown size={18} className={`text-muted transition-transform ${info ? "rotate-180" : ""}`} /></button>
            {info && <dl className="grid grid-cols-2 gap-x-4 gap-y-3 px-4 pb-4 text-[14px]">{([[t("حجم السياق", "Context window"), cur.maxInput ? compact(cur.maxInput) : "—", Sparkle], [t("أطول رد", "Longest reply"), cur.maxOutput ? compact(cur.maxOutput) : "—", Gauge], [t("بيقرأ صور", "Reads images"), cur.images ? t("نعم", "Yes") : t("لا", "No"), Img], [t("بيقرأ PDF", "Reads PDFs"), cur.pdf ? t("نعم", "Yes") : t("لا", "No"), FileText]] as const).map(([l, v, I]) => <div key={l}><dt className="flex items-center gap-1.5 text-[13px] text-muted"><I size={14} />{l}</dt><dd className="font-semibold">{v}</dd></div>)}<div className="col-span-2 text-[13px] leading-6 text-muted">{cur.from ? t(`القائمة جاية مباشرة من ${cur.from}. المعلومة اللي ما بيعطيها المزوّد بتظهر —.`, `This list comes straight from ${cur.from}. Details it doesn't publish show as —.`) : t("القائمة والمعلومات جاية مباشرة من حساب Anthropic المربوط.", "This list and its details come straight from the connected Anthropic account.")}</div></dl>}</div>}
        </div>)}
    </Sheet>
  );
}
export function ParamsForm({ model, value, onChange }: { model?: ModelInfo; value: Params; onChange(p: Params): void }) {
  const { t } = useT(), names: Record<string, string> = { low: t("خفيف", "Low"), medium: t("متوسط", "Medium"), high: t("عالي", "High"), xhigh: t("عالي جداً", "Very high"), max: t("الأقصى", "Max") };
  return <div className="space-y-5">
    {!!model?.efforts.length && <div><p className="mb-1.5 text-[14px] font-semibold text-[#c4c8d1]">{t("قوة التفكير", "Effort")}</p><div className="flex flex-wrap gap-2">{([undefined, ...model.efforts] as const).map((e) => <button key={e ?? "auto"} aria-pressed={value.effort === e} onClick={() => onChange({ ...value, effort: e })} className={`min-h-[44px] rounded-2xl border px-4 text-[14px] font-semibold ${value.effort === e ? "border-glow bg-glow/15" : "border-white/10 bg-white/[.04] text-muted"}`}>{e ? names[e] : t("تلقائي (متوسط)", "Default (medium)")}</button>)}</div><p className="mt-1.5 text-[13px] leading-6 text-muted">{t("أعلى يعني نتيجة أدق، بس أبطأ وبيصرف أكتر.", "Higher is more thorough, slower, and uses more.")}</p></div>}
    <label className="block"><span className="mb-1.5 block text-[14px] font-semibold text-[#c4c8d1]">{t("أطول رد (توكن)", "Longest reply (tokens)")}</span><input className="field num text-start" inputMode="numeric" placeholder="16000" value={value.maxTokens ?? ""} onChange={(e) => onChange({ ...value, maxTokens: Number(e.target.value.replace(/\D/g, "")) || undefined })} /><span className="mt-1.5 block text-[13px] text-muted">{t("بيشمل التفكير والرد.", "Covers thinking and the answer.")}{model?.maxOutput ? ` ${t("الحد", "Limit")}: ${model.maxOutput.toLocaleString("en")}` : ""}</span></label>
    <label className="block"><span className="mb-1.5 block text-[14px] font-semibold text-[#c4c8d1]">{t("تعليماتك", "Your instructions")}</span><textarea className="field min-h-[110px]" maxLength={4000} placeholder={t("مثال: جاوبني بالعربي وباختصار", "e.g. Answer briefly")} value={value.system ?? ""} onChange={(e) => onChange({ ...value, system: e.target.value })} /></label>
  </div>;
}
