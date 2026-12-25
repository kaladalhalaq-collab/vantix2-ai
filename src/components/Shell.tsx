"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { CodeXml, FolderClosed, House, LayoutGrid, MessageCircle, Plug, Settings, ShieldCheck } from "lucide-react";
import { useT } from "./i18n";
import { buzz, Mark, Word } from "./ui";
const isOn = (href: string, path: string) => (href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`));
/** Bottom bar on phones, side rail on wide screens. */
export default function Shell({ admin, children }: { admin: boolean; children: React.ReactNode }) {
  const path = usePathname(), { t } = useT();
  const main = [["/", t("الرئيسية", "Home"), House], ["/chat", t("المحادثة", "Chat"), MessageCircle], ["/studio", t("الاستوديو", "Studio"), CodeXml], ["/projects", t("مشاريعي", "Projects"), FolderClosed]] as const;
  const more = [["/connect", t("الربط", "Integrations"), Plug], ["/settings", t("الإعدادات", "Settings"), Settings], ...(admin ? [["/admin", t("الإدارة", "Admin"), ShieldCheck] as const] : [])] as const;
  const full = /^\/(chat|studio)\/./.test(path), inMore = more.some(([h]) => isOn(h, path));
  // the visible height without the on-screen keyboard
  useEffect(() => { const v = window.visualViewport; if (!v) return; const f = () => document.documentElement.style.setProperty("--vh", `${v.height}px`); f(); v.addEventListener("resize", f); return () => v.removeEventListener("resize", f); }, []);
  return (
    <div className="mx-auto flex min-h-[100dvh] w-full">
      <nav aria-label={t("التنقل", "Navigation")} className="sticky top-0 hidden h-[100dvh] w-[232px] shrink-0 flex-col gap-1 border-e border-white/[.07] bg-[#08090c] p-4 md:flex">
        <Link href="/" className="mb-6 flex items-center gap-2 px-1"><Mark size={38} id="side" /><Word className="text-[18px]" /></Link>
        {[...main, ...more].map(([h, l, I]) => { const on = isOn(h, path); return <Link key={h} href={h} aria-current={on ? "page" : undefined} className={`flex min-h-[46px] items-center gap-3 rounded-2xl px-3 text-[15px] font-semibold transition-colors ${on ? "bg-glow/[.14] text-white" : "text-muted hover:text-ink"}`}><I size={20} className={on ? "text-glow" : ""} />{l}</Link>; })}
      </nav>
      <main className="min-w-0 flex-1" style={full ? undefined : { paddingBottom: "var(--pad, 0)" }}>{children}</main>
      {!full && (
        <nav aria-label={t("التنقل", "Navigation")} className="glass fixed inset-x-0 bottom-0 z-40 border-t border-white/[.08] md:hidden" style={{ paddingBottom: "var(--bottom)" }}>
          <div className="grid h-[62px] grid-cols-5">
            {([...main, ["/settings", t("المزيد", "More"), LayoutGrid]] as const).map(([h, l, I]) => { const on = h === "/settings" ? inMore : isOn(h, path); return <Link key={h} href={h} onClick={buzz} aria-current={on ? "page" : undefined} className={`relative flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-transform active:scale-95 ${on ? "text-glow" : "text-muted"}`}>{on && <span className="absolute inset-x-6 top-0 h-[2px] rounded-full bg-glow shadow-[0_0_14px_2px_rgba(229,44,75,.7)]" />}<I size={23} strokeWidth={on ? 2.3 : 1.8} />{l}</Link>; })}
          </div>
        </nav>
      )}
    </div>
  );
}
export function Page({ title, action, children, wide }: { title: string; action?: React.ReactNode; children: React.ReactNode; wide?: boolean }) {
  return <div className={`mx-auto w-full px-4 pb-[calc(var(--tab)+24px)] md:px-8 md:pb-12 ${wide ? "max-w-6xl" : "max-w-3xl"}`}><header className="flex min-h-[60px] items-center justify-between gap-3 pb-3" style={{ paddingTop: "calc(var(--top) + 14px)" }}><h1 className="text-[26px] font-extrabold leading-[1.5]">{title}</h1>{action}</header>{children}</div>;
}
export function Bar({ title, sub, back, children }: { title: React.ReactNode; sub?: React.ReactNode; back: string; children?: React.ReactNode }) {
  const { ar, t } = useT();
  return <header className="glass z-20 shrink-0 border-b border-white/[.07]" style={{ paddingTop: "var(--top)" }}><div className="flex h-[58px] items-center gap-1 px-2 md:px-4"><Link href={back} className="icon-btn" aria-label={t("رجوع", "Back")}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ transform: ar ? "scaleX(-1)" : undefined }}><path d="m15 18-6-6 6-6" /></svg></Link><div className="min-w-0 flex-1">{typeof title === "string" ? <p className="truncate text-[16px] font-bold">{title}</p> : title}{sub}</div>{children}</div></header>;
}
