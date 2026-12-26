"use client";
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion, useDragControls } from "framer-motion";
import { AlertTriangle, Check, Loader2, RotateCw, X } from "lucide-react";
import { errText, useT } from "./i18n";
import type { ApiError } from "./api";

export const spring = { type: "spring" as const, bounce: 0, duration: 0.38 };
export const buzz = () => { try { navigator.vibrate?.(8); } catch { /* not supported */ } };
export const Spin = ({ size = 18 }: { size?: number }) => <Loader2 size={size} className="animate-spin" aria-hidden />;

/** The VANTIX mark: a steel V, folded down its middle, inside a crimson orbit. */
export function Mark({ size = 36, id = "m" }: { size?: number; id?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" fill="none" aria-hidden>
      <defs>
        <linearGradient id={`${id}a`} x1="28" y1="24" x2="62" y2="96" gradientUnits="userSpaceOnUse"><stop stopColor="#fff" /><stop offset=".55" stopColor="#b9bdc6" /><stop offset="1" stopColor="#7d828d" /></linearGradient>
        <linearGradient id={`${id}c`} x1="96" y1="24" x2="58" y2="96" gradientUnits="userSpaceOnUse"><stop stopColor="#d9dce2" /><stop offset=".5" stopColor="#6a6f7a" /><stop offset="1" stopColor="#3d414a" /></linearGradient>
        <linearGradient id={`${id}b`} x1="8" y1="90" x2="112" y2="26" gradientUnits="userSpaceOnUse"><stop stopColor="#7a0f20" /><stop offset=".5" stopColor="#E52C4B" /><stop offset="1" stopColor="#ff6b83" /></linearGradient>
      </defs>
      <path d="M103 27c9 13-13 38-46 54S-1 100 9 84" stroke={`url(#${id}b)`} strokeWidth="3.4" strokeLinecap="round" />
      <path d="M24 26h20l16 41v29H51Z" fill={`url(#${id}a)`} /><path d="M96 26H76L60 67v29h9Z" fill={`url(#${id}c)`} />
      <path d="M9 84C15 70 38 51 63 39s39-14 40-12" stroke={`url(#${id}b)`} strokeWidth="3.4" strokeLinecap="round" opacity=".55" />
    </svg>
  );
}
export const Word = ({ className = "text-[22px]" }: { className?: string }) => <span dir="ltr" className={`font-extrabold tracking-[.06em] ${className}`}><span className="text-ink">VANTIX</span> <span className="text-glow">AI</span></span>;

export function Sheet({ open, onClose, title, children, tall = false, foot }: { open: boolean; onClose(): void; title: string; children: React.ReactNode; tall?: boolean; foot?: React.ReactNode }) {
  const { t } = useT(), calm = useReducedMotion(), id = useId(), box = useRef<HTMLDivElement>(null), drag = useDragControls();
  const close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    if (!open) return; const before = document.activeElement as HTMLElement | null; document.body.style.overflow = "hidden"; box.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") close.current(); if (e.key === "Tab" && box.current) { const f = [...box.current.querySelectorAll<HTMLElement>("button:not(:disabled),a[href],input,textarea,select,[tabindex='0']")]; if (!f.length) return; const a = f[0], z = f[f.length - 1]; if (e.shiftKey && (document.activeElement === a || document.activeElement === box.current)) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } } };
    addEventListener("keydown", key); return () => { removeEventListener("keydown", key); document.body.style.overflow = ""; before?.focus?.(); };
  }, [open]);
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center">
          <motion.div className="absolute inset-0 bg-black/65" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} onClick={onClose} />
          <motion.div ref={box} tabIndex={-1} role="dialog" aria-modal aria-labelledby={id} drag={calm ? false : "y"} dragListener={false} dragControls={drag} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0.04, bottom: 0.7 }} onDragEnd={(_, i) => { if (i.offset.y + (i.velocity.y / 1000) * 499 * 0.35 > (box.current?.offsetHeight ?? 500) * 0.4) onClose(); }}
            initial={calm ? { opacity: 0 } : { y: "100%" }} animate={calm ? { opacity: 1 } : { y: 0 }} exit={calm ? { opacity: 0 } : { y: "100%" }} transition={spring}
            className={`relative flex w-full flex-col rounded-t-[28px] border border-white/10 bg-[#0d0f13] shadow-lift outline-none md:max-w-xl md:rounded-[28px] ${tall ? "h-[90dvh] md:h-[80dvh]" : "max-h-[88dvh]"}`}>
            <div className="shrink-0 cursor-grab touch-none pt-2.5 md:cursor-default" onPointerDown={(e) => drag.start(e)}><div className="mx-auto h-1 w-10 rounded-full bg-white/20 md:hidden" /></div>
            <div className="flex shrink-0 items-center justify-between gap-3 px-5 pb-3 pt-2"><h2 id={id} className="text-[18px] font-bold">{title}</h2><button className="icon-btn -me-2" onClick={onClose} aria-label={t("إغلاق", "Close")}><X size={21} /></button></div>
            <div className="scrolly min-h-0 flex-1 px-5 pb-5" style={foot ? undefined : { paddingBottom: "calc(20px + var(--bottom))" }}>{children}</div>
            {foot && <div className="shrink-0 border-t border-white/[.08] px-5 pt-3" style={{ paddingBottom: "calc(14px + var(--bottom))" }}>{foot}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
type ToastFn = { ok(m: string): void; err(e: unknown): void }; type AskOpts = { title: string; body?: string; yes: string; danger?: boolean };
const UiCtx = createContext<{ toast: ToastFn; ask(o: AskOpts): Promise<boolean> }>({ toast: { ok() {}, err() {} }, ask: async () => false });
export const useUi = () => useContext(UiCtx);
export function UiProvider({ children }: { children: React.ReactNode }) {
  const { ar, t } = useT(), [msg, setMsg] = useState<{ id: number; ok: boolean; text: string } | null>(null), [q, setQ] = useState<(AskOpts & { done(v: boolean): void }) | null>(null), timer = useRef(0);
  const show = useCallback((ok: boolean, text: string) => { clearTimeout(timer.current); setMsg({ id: Date.now(), ok, text }); timer.current = window.setTimeout(() => setMsg(null), ok ? 2600 : 6000); }, []);
  const [v] = useState(() => ({ toast: { ok: (m: string) => { buzz(); show(true, m); }, err: (e: unknown) => { const a = e as ApiError; show(false, errText(a?.code ?? "server", a?.detail, ar)); } }, ask: (o: AskOpts) => new Promise<boolean>((done) => setQ({ ...o, done })) }));
  const end = (r: boolean) => { q?.done(r); setQ(null); };
  return (
    <UiCtx.Provider value={v}>
      {children}
      <Sheet open={!!q} onClose={() => end(false)} title={q?.title ?? ""} foot={<div className="grid grid-cols-2 gap-3"><button className="btn-soft" onClick={() => end(false)}>{t("إلغاء", "Cancel")}</button><button className={q?.danger ? "btn-line" : "btn-red"} onClick={() => end(true)}>{q?.yes}</button></div>}>{q?.body && <p className="whitespace-pre-wrap break-words text-[15px] leading-7 text-[#c4c8d1]">{q.body}</p>}</Sheet>
      <div className="pointer-events-none fixed inset-x-0 top-0 z-[60] flex justify-center px-4" style={{ paddingTop: "calc(var(--top) + 12px)" }} role="status" aria-live="polite">
        <AnimatePresence>{msg && <motion.div key={msg.id} initial={{ opacity: 0, y: -24, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -16 }} transition={spring} onClick={() => setMsg(null)} className="pointer-events-auto flex max-w-md items-start gap-3 rounded-2xl border border-white/10 bg-[#171a20] px-4 py-3 text-[14px] leading-6 shadow-lift">{msg.ok ? <Check size={18} className="mt-0.5 shrink-0 text-good" /> : <AlertTriangle size={18} className="mt-0.5 shrink-0 text-glow" />}<span className="min-w-0 break-words">{msg.text}</span></motion.div>}</AnimatePresence>
      </div>
    </UiCtx.Provider>
  );
}
export function Problem({ error, retry }: { error: ApiError; retry?(): void }) {
  const { ar, t } = useT(), go = error.code === "connect_github" || error.code === "connect_vercel";
  return <div className="card flex flex-col items-center gap-3 px-6 py-8 text-center"><AlertTriangle className="text-glow" size={26} /><p className="max-w-sm text-[15px] leading-7">{errText(error.code, error.detail, ar)}</p>{go ? <a className="btn-red" href="/connect">{t("افتح صفحة الربط", "Open integrations")}</a> : retry && <button className="btn-soft" onClick={retry}><RotateCw size={16} />{t("جرّب مرة تانية", "Try again")}</button>}</div>;
}
export const Empty = ({ icon, title, body, action }: { icon: React.ReactNode; title: string; body?: string; action?: React.ReactNode }) => <div className="flex flex-col items-center gap-3 px-6 py-12 text-center"><span className="text-glow">{icon}</span><p className="text-[17px] font-bold">{title}</p>{body && <p className="max-w-xs text-[14px] leading-7 text-muted">{body}</p>}{action}</div>;
export const Rows = ({ n = 4, h = 72 }: { n?: number; h?: number }) => <div className="space-y-3" aria-hidden>{Array.from({ length: n }, (_, i) => <div key={i} className="skeleton" style={{ height: h }} />)}</div>;
export const Seg = <T extends string>({ value, onChange, items, label }: { value: T; onChange(v: T): void; items: [T, React.ReactNode][]; label: string }) => <div role="tablist" aria-label={label} className="noscroll flex gap-1 overflow-x-auto rounded-2xl border border-white/[.08] bg-black/40 p-1">{items.map(([v, l]) => <button key={v} role="tab" aria-selected={v === value} onClick={() => { buzz(); onChange(v); }} className={`flex min-h-[40px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-[13px] font-semibold transition-colors ${v === value ? "bg-gradient-to-b from-glow to-accent text-white" : "text-muted"}`}>{l}</button>)}</div>;
export const Switch = ({ on, onChange, label, sub }: { on: boolean; onChange(v: boolean): void; label: string; sub?: string }) => <button role="switch" aria-checked={on} onClick={() => { buzz(); onChange(!on); }} className="flex min-h-[54px] w-full items-center justify-between gap-4 py-2 text-start"><span><span className="block text-[15px] font-semibold">{label}</span>{sub && <span className="block text-[13px] leading-5 text-muted">{sub}</span>}</span><span className={`h-7 w-12 shrink-0 rounded-full p-0.5 transition-colors ${on ? "bg-glow" : "bg-white/15"}`}><span className={`block h-6 w-6 rounded-full bg-white shadow transition-transform ${on ? "ltr:translate-x-5 rtl:-translate-x-5" : ""}`} /></span></button>;
export const Field = ({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) => <label className="block"><span className="mb-1.5 block text-[14px] font-semibold text-[#c4c8d1]">{label}</span>{children}{hint && <span className="mt-1.5 block text-[13px] leading-6 text-muted">{hint}</span>}</label>;
