"use client";
import { useSyncExternalStore } from "react";
import { WrapText } from "lucide-react";
import { useT } from "./i18n";
import { buzz } from "./ui";
/** One choice for all code in the app: long lines run on and slide sideways, or fold into the screen. */
const KEY = "nx_wrap", subs = new Set<() => void>(); let on: boolean | null = null;
const read = () => { if (on === null) { try { on = localStorage.getItem(KEY) === "1"; } catch { on = false; } document.documentElement.classList.toggle("wrap-code", on); } return on; };
const set = (v: boolean) => { on = v; document.documentElement.classList.toggle("wrap-code", v); try { localStorage.setItem(KEY, v ? "1" : "0"); } catch { /* this visit only */ } subs.forEach((f) => f()); };
export const useWrap = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, read, () => false);
export function WrapButton({ className = "h-10 w-10" }: { className?: string }) { const { t } = useT(), v = useWrap(); return <button className={`grid shrink-0 place-items-center active:opacity-60 ${v ? "text-glow" : "text-muted"} ${className}`} aria-pressed={v} aria-label={t("لف السطور الطويلة", "Wrap long lines")} title={t("لف السطور الطويلة", "Wrap long lines")} onClick={(e) => { e.stopPropagation(); buzz(); set(!v); }}><WrapText size={16} /></button>; }
