"use client";
import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { setLang, useT } from "./i18n";
import { Field, Mark, Spin, Word } from "./ui";
import { browserDb } from "./Thread";
type Mode = "in" | "up" | "forgot" | "reset";
export default function Login({ reset, linkError }: { reset: boolean; linkError: boolean }) {
  const { t, ar } = useT(), [mode, setMode] = useState<Mode>(reset ? "reset" : "in"), [email, setEmail] = useState(""), [pw, setPw] = useState(""), [name, setName] = useState(""), [see, setSee] = useState(false), [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(linkError ? { ok: false, text: t("الرابط انتهى أو انفتح قبل. اطلب واحد جديد.", "That link expired or was already used. Request a new one.") } : null);
  const say: Record<string, string> = { invalid_credentials: t("الإيميل أو كلمة السر غلط.", "Wrong email or password."), email_not_confirmed: t("أكّد إيميلك من الرسالة اللي وصلتك أول.", "Confirm your email from the message we sent first."), user_already_exists: t("هالإيميل مسجّل. سجّل دخول.", "That email is registered. Sign in instead."), weak_password: t("كلمة السر ضعيفة. خليها أطول ومنوعة.", "Weak password. Make it longer and more varied."), over_email_send_rate_limit: t("انبعتت رسايل كتير. استنى شوي.", "Too many emails sent. Wait a little."), signup_disabled: t("التسجيل مسكّر حالياً.", "Sign-ups are closed.") };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); if (busy) return; setBusy(true); setMsg(null); const a = browserDb().auth, back = `${location.origin}/auth/callback`; let ok = "", error: { code?: string } | null = null;
    try {
      if (mode === "in") { ({ error } = await a.signInWithPassword({ email, password: pw })); if (!error) return void (location.href = "/"); }
      else if (mode === "up") { const r = await a.signUp({ email, password: pw, options: { data: { name }, emailRedirectTo: back } }); error = r.error; if (!error && r.data.session) return void (location.href = "/"); ok = t("وصلتك رسالة تأكيد على إيميلك. افتح الرابط فيها.", "Check your email and open the confirmation link."); }
      else if (mode === "forgot") { ({ error } = await a.resetPasswordForEmail(email, { redirectTo: `${back}?next=reset` })); ok = t("إذا الإيميل مسجّل، بيوصلك رابط لتغيير كلمة السر.", "If that email is registered, a reset link is on its way."); }
      else { ({ error } = await a.updateUser({ password: pw })); if (!error) return void (location.href = "/"); }
      setMsg(error ? { ok: false, text: say[error.code ?? ""] ?? t("ما زبطت. تأكد من البيانات وجرّب.", "That didn't work. Check the details and try again.") } : { ok: true, text: ok });
    } catch { setMsg({ ok: false, text: t("ما في اتصال. جرّب كمان مرة.", "No connection. Try again.") }); } finally { setBusy(false); }
  };
  const cta = { in: t("دخول", "Sign in"), up: t("إنشاء حساب", "Create account"), forgot: t("ابعتلي الرابط", "Send the link"), reset: t("احفظ كلمة السر", "Save password") }[mode];
  return (
    <main className="stars relative mx-auto flex min-h-[100dvh] max-w-md flex-col justify-center gap-7 px-6 py-10">
      <button className="absolute end-4 min-h-[44px] px-3 text-[14px] font-semibold text-muted" style={{ top: "calc(var(--top) + 10px)" }} onClick={() => setLang(ar ? "en" : "ar")}>{ar ? "English" : "العربية"}</button>
      <div className="flex flex-col items-center gap-2"><Mark size={96} /><Word className="text-[30px]" /><p className="text-[14px] text-muted">{t("عالمك الذكي للتطوير", "Your intelligent development world")}</p></div>
      <form onSubmit={submit} className="card space-y-4 p-5">
        <h1 className="text-[19px] font-bold">{{ in: t("تسجيل الدخول", "Sign in"), up: t("حساب جديد", "New account"), forgot: t("نسيت كلمة السر", "Forgot password"), reset: t("كلمة سر جديدة", "New password") }[mode]}</h1>
        {mode === "up" && <Field label={t("الاسم", "Name")}><input className="field" required maxLength={60} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></Field>}
        {mode !== "reset" && <Field label={t("الإيميل", "Email")}><input className="field text-start" dir="ltr" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>}
        {mode !== "forgot" && <Field label={t("كلمة السر", "Password")} hint={mode === "in" ? undefined : t("10 أحرف على الأقل", "At least 10 characters")}><span className="relative block"><input className="field pe-12 text-start" dir="ltr" type={see ? "text" : "password"} required minLength={mode === "in" ? 1 : 10} autoComplete={mode === "in" ? "current-password" : "new-password"} value={pw} onChange={(e) => setPw(e.target.value)} /><button type="button" className="absolute right-1 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center text-muted" aria-label={see ? t("إخفاء", "Hide") : t("إظهار", "Show")} onClick={() => setSee(!see)}>{see ? <EyeOff size={18} /> : <Eye size={18} />}</button></span></Field>}
        {msg && <p role="status" className={`text-[14px] leading-7 ${msg.ok ? "text-good" : "text-[#ff8096]"}`}>{msg.text}</p>}
        <button className="btn-red w-full" disabled={busy}>{busy && <Spin />}{cta}</button>
        {mode !== "reset" && <div className="flex flex-wrap justify-between text-[14px] font-semibold"><button type="button" className="min-h-[44px] text-[#ff8096]" onClick={() => { setMode(mode === "up" ? "in" : "up"); setMsg(null); }}>{mode === "up" ? t("عندي حساب", "I have an account") : t("حساب جديد", "New account")}</button><button type="button" className="min-h-[44px] text-muted" onClick={() => { setMode(mode === "forgot" ? "in" : "forgot"); setMsg(null); }}>{mode === "forgot" ? t("رجوع", "Back") : t("نسيت كلمة السر؟", "Forgot password?")}</button></div>}
      </form>
    </main>
  );
}
