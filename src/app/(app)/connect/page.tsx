"use client";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { ExternalLink, GitFork, SquareTerminal, Triangle } from "lucide-react";
import { api, forget, useApi } from "@/components/api";
import { ago, errText, useT } from "@/components/i18n";
import { Field, Problem, Rows, Sheet, Spin, useUi } from "@/components/ui";
import { Glyph } from "@/components/Models";
import Connectors from "@/components/Connectors";
import Providers from "@/components/Providers";
import { Page } from "@/components/Shell";
type Res = { connections: { provider: "github" | "vercel"; meta: { login?: string; via?: string }; created_at: string }[]; ai: { ok: boolean; models: number; error?: string }; sandbox: boolean; canRun: boolean; oauth: boolean };
function Connect() {
  const { t, ar } = useT(), { toast, ask } = useUi(), sp = useSearchParams(), { data, error, reload } = useApi<Res>("/api/connections"), [form, setForm] = useState<"github" | "vercel" | null>(null), [token, setToken] = useState(""), [busy, setBusy] = useState(false), told = useRef(false);
  useEffect(() => { if (told.current) return; if (sp.get("ok")) { told.current = true; toast.ok(t("انربط GitHub", "GitHub connected")); } else if (sp.get("error")) { told.current = true; toast.err({ code: "gh_bad" }); } }, [sp, t, toast]);
  const save = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); try { await api("/api/connections", { body: { provider: form, token } }); forget(); setForm(null); await reload(); toast.ok(t("انربط الحساب", "Connected")); } catch (x) { toast.err(x); } setToken(""); setBusy(false); };
  const drop = async (p: "github" | "vercel") => { if (!(await ask({ title: t("فك الربط؟", "Disconnect?"), body: t("بينحذف التوكن من عنا. مشاريعك بتضل، بس ما بتشتغل لحد ما تربط من جديد.", "The saved token is deleted. Your projects stay but won't work until you reconnect."), yes: t("فك الربط", "Disconnect"), danger: true }))) return; try { await api(`/api/connections?provider=${p}`, { method: "DELETE" }); forget(); await reload(); } catch (e) { toast.err(e); } };
  if (error && !data) return <Page title={t("الربط مع الخدمات", "Integrations")}><Problem error={error} retry={reload} /></Page>;
  const Card = ({ icon, name, about, ok, status, children }: { icon: React.ReactNode; name: string; about: string; ok: boolean; status: string; children?: React.ReactNode }) => <div className="card p-4"><div className="flex items-start gap-4"><span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl border border-white/10 bg-black/40">{icon}</span><div className="min-w-0 flex-1"><div className="flex items-center justify-between gap-2"><b dir="ltr" className="truncate text-[17px]">{name}</b><span className={`chip shrink-0 ${ok ? "bg-good/15 text-good" : "bg-white/[.08] text-muted"}`}>{ok ? t("متصل", "Connected") : t("مش مربوط", "Not connected")}</span></div><p className="text-[14px] leading-6 text-muted">{about}</p><p className="mt-1 break-words text-[13.5px] leading-6 text-[#c4c8d1]">{status}</p></div></div>{children && <div className="mt-4 flex flex-wrap gap-2">{children}</div>}</div>;
  const c = (p: string) => data?.connections.find((x) => x.provider === p), gh = c("github"), vc = c("vercel"), since = (x?: { created_at: string; meta: { login?: string } }) => (x ? `${x.meta.login ?? ""} · ${ago(x.created_at, ar)}` : "");
  return (
    <Page title={t("الربط مع الخدمات", "Integrations")}>
      {!data ? <Rows n={4} h={140} /> : <div className="space-y-3">
        <Card icon={<Glyph line="opus" size={30} />} name="Claude API" about={t("نماذج Claude للمحادثة والبرمجة", "Claude models for chat and code")} ok={data.ai.ok} status={data.ai.ok ? t(`${data.ai.models} نموذج متاح لحسابك`, `${data.ai.models} models available to this account`) : errText(data.ai.error ?? "nokey", undefined, ar)} />
        <Card icon={<GitFork size={28} />} name="GitHub" about={t("مستودعاتك والفروع والرفع", "Your repositories, branches and commits")} ok={!!gh} status={since(gh)}>{gh ? <button className="btn-soft" onClick={() => drop("github")}>{t("فك الربط", "Disconnect")}</button> : <>{data.oauth && <a className="btn-red" href="/api/github?connect">{t("اربط بحساب GitHub", "Connect with GitHub")}</a>}<button className={data.oauth ? "btn-soft" : "btn-red"} onClick={() => setForm("github")}>{t("اربط بتوكن", "Use a token")}</button></>}</Card>
        <Card icon={<Triangle size={26} fill="currentColor" />} name="Vercel" about={t("النشر ومتابعة النسخ", "Deployments and their status")} ok={!!vc} status={since(vc)}><button className={vc ? "btn-soft" : "btn-red"} onClick={() => (vc ? drop("vercel") : setForm("vercel"))}>{vc ? t("فك الربط", "Disconnect") : t("اربط Vercel", "Connect Vercel")}</button></Card>
        <Card icon={<SquareTerminal size={27} />} name={t("بيئة التشغيل", "Run environment")} about={t("جهاز معزول لكل مشروع: أوامر وبناء ومعاينة", "An isolated machine per project: commands, builds, preview")} ok={data.sandbox && data.canRun} status={!data.sandbox ? t("بتشتغل لحالها لما التطبيق يكون على Vercel.", "Works by itself once the app is hosted on Vercel.") : !data.canRun ? errText("sb_denied", undefined, ar) : ""} />
      </div>}
      <Providers />
      <Connectors />
      <Sheet open={!!form} onClose={() => { setForm(null); setToken(""); }} title={form === "github" ? t("ربط GitHub", "Connect GitHub") : t("ربط Vercel", "Connect Vercel")}>
        <form className="space-y-4" onSubmit={save}>
          <ol className="list-decimal space-y-2 ps-5 text-[14.5px] leading-7 text-[#c4c8d1] marker:text-glow">{form === "github" ? <><li>{t("افتح صفحة التوكن من الزر تحت.", "Open the token page below.")}</li><li>{t("Repository access: اختار المستودعات اللي بدك تشتغل عليها بس.", "Repository access: choose only the repositories you'll work on.")}</li><li>{t("Permissions: خلي Contents وPull requests على Read and write.", "Permissions: set Contents and Pull requests to Read and write.")}</li><li>{t("انسخ التوكن والصقه هون.", "Copy the token and paste it here.")}</li></> : <><li>{t("افتح صفحة التوكن من الزر تحت.", "Open the token page below.")}</li><li>{t("اكتب اسم، واختار الـ Scope تبع حسابك، ومدة انتهاء.", "Name it, choose your account as scope, and set an expiry.")}</li><li>{t("انسخ التوكن والصقه هون.", "Copy the token and paste it here.")}</li></>}</ol>
          <a className="btn-soft w-full" target="_blank" rel="noreferrer" href={form === "github" ? "https://github.com/settings/personal-access-tokens/new" : "https://vercel.com/account/settings/tokens"}><ExternalLink size={17} />{t("افتح صفحة التوكن", "Open the token page")}</a>
          <Field label={t("التوكن", "Token")} hint={t("بينحفظ مشفّر على السيرفر، وما بيرجع للمتصفح أبداً.", "Stored encrypted on the server and never sent back to the browser.")}><input className="field text-left font-mono" dir="ltr" type="password" autoComplete="off" required minLength={20} value={token} onChange={(e) => setToken(e.target.value)} /></Field>
          <button className="btn-red w-full" disabled={busy || token.length < 20}>{busy && <Spin />}{t("تحقق واربط", "Check and connect")}</button>
        </form>
      </Sheet>
    </Page>
  );
}
export default function P() { return <Suspense><Connect /></Suspense>; }
