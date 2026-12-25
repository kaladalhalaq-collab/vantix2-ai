"use client";
import { useEffect, useState } from "react";
import { Download, Share, X } from "lucide-react";
import { useT } from "./i18n";
import { buzz, Mark, Sheet } from "./ui";
type Ask = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> };
type W = Window & { __nx?: Ask | null };
/** Samsung Internet's own package is blocked by Play Protect on many phones, so the install page opens in Chrome instead. */
const chrome = () => `intent://${location.host}/get#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent("https://play.google.com/store/apps/details?id=com.android.chrome")};end`;
export function useInstall() {
  const [s, set] = useState<{ known: boolean; done: boolean; ask: Ask | null; kind: "ios" | "samsung" | "android" | "other" }>({ known: false, done: false, ask: null, kind: "other" });
  useEffect(() => {
    const ua = navigator.userAgent, kind = /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1) ? "ios" : /samsungbrowser/i.test(ua) ? "samsung" : /android/i.test(ua) ? "android" : "other";
    const read = () => set({ known: true, done: matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true, ask: (window as W).__nx ?? null, kind });
    const yes = () => { if (kind !== "samsung") set((x) => ({ ...x, done: true, ask: null })); };
    read(); addEventListener("nx-install", read); addEventListener("appinstalled", yes); return () => { removeEventListener("nx-install", read); removeEventListener("appinstalled", yes); };
  }, []);
  return s;
}
export function InstallButton({ className = "btn-red", children }: { className?: string; children?: React.ReactNode }) {
  const { t } = useT(), i = useInstall(), [help, setHelp] = useState(false);
  const go = async () => { buzz(); if (i.ask && i.kind !== "samsung") { await i.ask.prompt(); await i.ask.userChoice.catch(() => null); (window as W).__nx = null; dispatchEvent(new Event("nx-install")); } else setHelp(true); };
  const steps = i.kind === "ios" ? [t("افتح الموقع من Safari.", "Open this site in Safari."), t("اضغط زر المشاركة تحت.", "Tap the Share button."), t("اختار «إضافة إلى الشاشة الرئيسية»، وبعدها «إضافة».", "Choose Add to Home Screen, then Add.")] : i.kind === "android" ? [t("افتح الموقع من Chrome.", "Open this site in Chrome."), t("اضغط النقاط الثلاث فوق.", "Tap the three dots at the top."), t("اختار «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».", "Choose Install app or Add to Home screen.")] : [t("افتح الموقع من Chrome أو Edge.", "Open this site in Chrome or Edge."), t("اضغط أيقونة التثبيت بشريط العنوان.", "Press the install icon in the address bar.")];
  return <><button className={className} onClick={() => void go()}>{children ?? <><Download size={18} />{t("نزّل التطبيق", "Install the app")}</>}</button>
    <Sheet open={help} onClose={() => setHelp(false)} title={i.kind === "samsung" ? t("نزّله من Chrome", "Install from Chrome") : t("تنزيل التطبيق", "Install the app")}>{i.kind === "samsung" ? <div className="space-y-4"><p className="text-[15px] leading-7 text-[#c4c8d1]">{t("متصفح Samsung بيعمل نسخة ممكن يمنعها Play Protect. من Chrome بينزل عادي.", "Play Protect may block the version Samsung Internet makes. From Chrome it installs normally.")}</p><button className="btn-red w-full" onClick={() => { location.href = chrome(); }}>{t("افتح Chrome ونزّل", "Open Chrome and install")}</button></div> : <ol className="space-y-3">{steps.map((x, n) => <li key={x} className="flex items-center gap-3 text-[15px] leading-7"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-glow/15 font-bold text-[#ff8096]">{n + 1}</span><span>{x}</span>{i.kind === "ios" && n === 1 && <Share size={18} className="text-muted" />}</li>)}</ol>}</Sheet></>;
}
/** On the home page until it is installed or put away. */
export function InstallCard() {
  const { t } = useT(), i = useInstall(), [off, setOff] = useState(true);
  useEffect(() => { try { setOff(localStorage.getItem("nx_install_off") === "1"); } catch { setOff(false); } }, []);
  if (!i.known || i.done || off || i.kind === "other") return null;
  return <div className="card mt-5 flex items-center gap-3 p-3 ps-4"><Mark size={40} id="inst" /><span className="min-w-0 flex-1"><b className="block text-[15px]">{t("خليه على شاشتك", "Keep it on your phone")}</b><span className="block text-[13px] leading-5 text-muted">{t("بيفتح ملء الشاشة زي أي تطبيق", "Opens full screen, like any app")}</span></span><InstallButton className="btn-red px-3.5 text-[14px]">{t("نزّل", "Install")}</InstallButton><button className="icon-btn -mx-1 text-muted" aria-label={t("إخفاء", "Hide")} onClick={() => { setOff(true); try { localStorage.setItem("nx_install_off", "1"); } catch { /* stays hidden for this visit */ } }}><X size={18} /></button></div>;
}
