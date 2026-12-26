"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { BellRing, Zap, ChevronLeft, ChevronRight, Globe, LogOut, MonitorSmartphone, Plug, ShieldCheck, SlidersHorizontal, UserRound } from "lucide-react";
import { api, forget, useApi } from "@/components/api";
import { compact, errText, setLang, useT } from "@/components/i18n";
import { Field, Problem, Rows, Sheet, Spin, Switch, useUi } from "@/components/ui";
import { ParamsForm, useModels } from "@/components/Models";
import { useNotify } from "@/components/Notify";
import { InstallButton, useInstall } from "@/components/Install";
import { Page } from "@/components/Shell";
import { browserDb } from "@/components/Thread";
import Usage, { type Day } from "@/components/Usage";
import type { Params } from "@/lib/ai/types";
type Res = { me: { email: string; name: string; role: string; prefs: { params?: Params; free?: boolean } }; today: { used: number; limit: number | null }; days: Day[] };
export default function Settings() {
  const inst = useInstall(), bell = useNotify();
  const { t, ar } = useT(), { toast, ask } = useUi(), { data, error, reload } = useApi<Res>("/api/me"), models = useModels(), [sheet, setSheet] = useState<"name" | "ai" | null>(null), [name, setName] = useState(""), [p, setP] = useState<Params>({}), [busy, setBusy] = useState(false), Go = ar ? ChevronLeft : ChevronRight;
  useEffect(() => { if (data) { setName(data.me.name); setP(data.me.prefs.params ?? {}); } }, [data]);
  if (error && !data) return <Page title={t("الإعدادات", "Settings")}><Problem error={error} retry={reload} /></Page>; if (!data) return <Page title={t("الإعدادات", "Settings")}><Rows n={6} h={54} /></Page>;
  const save = async (b: object) => { setBusy(true); try { await api("/api/me", { method: "PATCH", body: b }); await reload(); toast.ok(t("انحفظ", "Saved")); setSheet(null); } catch (e) { toast.err(e); } setBusy(false); };
  const out = async (all: boolean) => { if (all && !(await ask({ title: t("خروج من كل الأجهزة؟", "Sign out everywhere?"), yes: t("تسجيل خروج", "Sign out"), danger: true }))) return; try { if (all) await api("/api/me", { method: "DELETE" }); await browserDb().auth.signOut({ scope: "local" }); } catch { /* the page reload settles it */ } forget(); location.href = "/login"; };
  const role = { owner: t("المالك", "Owner"), admin: t("إدارة", "Admin"), member: t("عضو", "Member") }[data.me.role], R = ({ icon: I, children, onClick, href, end }: { icon: typeof Globe; children: React.ReactNode; onClick?(): void; href?: string; end?: React.ReactNode }) => { const x = <><I size={20} className="text-glow" /><span className="flex-1 font-semibold">{children}</span>{end}<Go size={18} className="text-muted" /></>; return href ? <Link href={href} className="row">{x}</Link> : <button className="row" onClick={onClick}>{x}</button>; };
  return (
    <Page title={t("الإعدادات", "Settings")}>
      <button className="card flex w-full items-center gap-4 p-4 text-start" onClick={() => setSheet("name")}><span className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-gradient-to-br from-glow to-[#5a0f1d] text-[26px] font-extrabold uppercase">{[...data.me.name][0]}</span><span className="min-w-0 flex-1"><b className="block truncate text-[19px]">{data.me.name}</b><span dir="ltr" className="block truncate text-start text-[13px] text-muted">{data.me.email}</span><span className="chip mt-1 bg-glow/15 text-[#ff8096]">{role}</span></span><Go size={20} className="text-muted" /></button>
      <div className="card mt-4 divide-y divide-white/[.07]"><R icon={SlidersHorizontal} onClick={() => setSheet("ai")}>{t("إعدادات الذكاء الاصطناعي", "AI defaults")}</R><R icon={Plug} href="/connect">{t("الربط مع الخدمات", "Integrations")}</R><R icon={Globe} onClick={() => setLang(ar ? "en" : "ar")} end={<span className="text-[14px] text-muted">{ar ? "العربية" : "English"}</span>}>{t("اللغة", "Language")}</R>{data.me.role !== "member" && <R icon={ShieldCheck} href="/admin">{t("لوحة الإدارة", "Admin panel")}</R>}</div>
      {bell.state !== "none" && <div className="card mt-4 flex items-center gap-3 px-4 py-1"><BellRing size={20} className="shrink-0 text-glow" /><div className="min-w-0 flex-1"><Switch on={bell.state === "on"} onChange={(v) => void bell.turn(v)} label={t("إشعار لما يخلص الشغل", "Notice when work is done")} sub={bell.state === "off" ? errText("push_off", undefined, ar) : t("على هالجهاز، حتى لو التطبيق مسكّر", "On this device, even when the app is closed")} /></div></div>}
      {data.me.role === "owner" && <div className="card mt-4 flex items-center gap-3 px-4 py-1"><Zap size={20} className="shrink-0 text-glow" /><div className="min-w-0 flex-1"><Switch on={data.me.prefs.free !== false} onChange={(v) => void save({ free: v })} label={t("حرية كاملة للمساعد", "Full freedom for the agent")} sub={t("بالاستوديو: أوامر وتنزيل وحذف وإنترنت بدون ما يسألك. الرفع والنشر بيضلوا بزرّك.", "In Studio: commands, installs, deletions and internet without asking. Pushing and publishing stay on your button.")} /></div></div>}
      {inst.known && !inst.done && <InstallButton className="btn-soft mt-4 w-full" />}
      <h2 className="mb-3 mt-8 text-[17px] font-bold">{t("الاستهلاك", "Usage")}</h2><div className="card p-4"><p className="mb-4 text-[14.5px]">{t("اليوم", "Today")}: <b className="num">{compact(data.today.used)}{data.today.limit !== null && ` / ${compact(data.today.limit)}`}</b></p><Usage days={data.days} /></div>
      <h2 className="mb-3 mt-8 text-[17px] font-bold">{t("الأمان", "Security")}</h2><div className="card divide-y divide-white/[.07]"><R icon={UserRound} href="/login?reset=1">{t("تغيير كلمة السر", "Change password")}</R><R icon={MonitorSmartphone} onClick={() => out(true)}>{t("خروج من كل الأجهزة", "Sign out everywhere")}</R><R icon={LogOut} onClick={() => out(false)}>{t("تسجيل خروج", "Sign out")}</R></div>
      <Sheet open={sheet === "name"} onClose={() => setSheet(null)} title={t("حسابي", "My account")}><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save({ name }); }}><Field label={t("الاسم", "Name")}><input className="field" dir="auto" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /></Field><button className="btn-red w-full" disabled={busy}>{busy && <Spin />}{t("احفظ", "Save")}</button></form></Sheet>
      <Sheet open={sheet === "ai"} onClose={() => setSheet(null)} title={t("لكل محادثة جديدة", "For every new chat")} foot={<button className="btn-red w-full" disabled={busy} onClick={() => save({ params: p })}>{busy && <Spin />}{t("احفظ", "Save")}</button>}><ParamsForm model={models.find(models.data?.selected)} value={p} onChange={setP} /></Sheet>
    </Page>
  );
}
