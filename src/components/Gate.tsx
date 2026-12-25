"use client";
import { useT } from "./i18n";
import { Mark, Word } from "./ui";
import { browserDb } from "./Thread";
/** Full-screen states before the app: not configured, waiting, blocked. */
export default function Gate({ state, need = [], email }: { state: "setup" | "schema" | "pending" | "blocked"; need?: string[]; email?: string }) {
  const { t } = useT();
  const title = { setup: t("باقي خطوة الإعداد", "One setup step left"), schema: t("قاعدة البيانات بدها تجهيز", "The database needs its tables"), pending: t("حسابك بانتظار الموافقة", "Waiting for approval"), blocked: t("حسابك موقوف", "Your account is blocked") }[state];
  return <main className="stars mx-auto flex min-h-[100dvh] max-w-md flex-col items-center justify-center gap-5 px-6 text-center"><Mark size={84} /><Word /><h1 className="text-[22px] font-bold">{title}</h1>
    {state === "setup" && <><p className="text-[15px] leading-7 text-muted">{t("ضيف هالمتغيرات بإعدادات مشروعك على Vercel (Environment Variables)، وبعدها اعمل Redeploy.", "Add these in your Vercel project's Environment Variables, then redeploy.")}</p><ul dir="ltr" className="card w-full divide-y divide-white/[.07] px-4 text-start font-mono text-[13px]">{need.map((n) => <li key={n} className="py-3">{n}</li>)}</ul></>}
    {state === "schema" && <p className="text-[15px] leading-7 text-muted">{t("افتح SQL Editor بمشروع Supabase، وشغّل ملف", "Open the SQL editor in Supabase and run")} <code>supabase/001_nexus.sql</code></p>}
    {state === "pending" && <p className="text-[15px] leading-7 text-muted">{t("أول ما الإدارة توافق بتقدر تدخل بنفس الحساب:", "You can enter with this account once an admin approves it:")} <span dir="ltr">{email}</span></p>}
    {(state === "pending" || state === "blocked") && <div className="flex gap-3"><button className="btn-red" onClick={() => location.reload()}>{t("تحقق مرة تانية", "Check again")}</button><button className="btn-soft" onClick={async () => { await browserDb().auth.signOut(); location.href = "/login"; }}>{t("تسجيل خروج", "Sign out")}</button></div>}
  </main>;
}
