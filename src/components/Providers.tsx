"use client";
import { useState } from "react";
import { ChevronDown, ExternalLink, Plus } from "lucide-react";
import { api, forget, useApi } from "./api";
import { useT } from "./i18n";
import { buzz, Field, Problem, Rows, Sheet, Spin, useUi } from "./ui";
import { Tile } from "./Connectors";
type P = { id: string; name: string; url: string };
/** Every one of these answers in the same "chat completions" format. The model list itself always comes from the service. */
const LIST: { name: string; url: string; keys: string; ar: string; en: string }[] = [
  { name: "OpenRouter", url: "https://openrouter.ai/api/v1", keys: "https://openrouter.ai/settings/keys", ar: "مفتاح واحد لمئات النماذج", en: "One key for hundreds of models" },
  { name: "OpenAI", url: "https://api.openai.com/v1", keys: "https://platform.openai.com/api-keys", ar: "نماذج GPT", en: "GPT models" },
  { name: "Google Gemini", url: "https://generativelanguage.googleapis.com/v1beta/openai", keys: "https://aistudio.google.com/apikey", ar: "نماذج Gemini", en: "Gemini models" },
  { name: "xAI Grok", url: "https://api.x.ai/v1", keys: "https://console.x.ai", ar: "نماذج Grok", en: "Grok models" },
  { name: "DeepSeek", url: "https://api.deepseek.com", keys: "https://platform.deepseek.com/api_keys", ar: "نماذج DeepSeek", en: "DeepSeek models" },
  { name: "Mistral", url: "https://api.mistral.ai/v1", keys: "https://console.mistral.ai/api-keys", ar: "نماذج Mistral", en: "Mistral models" },
  { name: "Groq", url: "https://api.groq.com/openai/v1", keys: "https://console.groq.com/keys", ar: "نماذج مفتوحة سريعة", en: "Open models, served fast" },
];
export default function Providers() {
  const { t, ar } = useT(), { toast, ask } = useUi(), { data, error, reload } = useApi<{ providers: P[] }>("/api/providers"), [add, setAdd] = useState<{ name: string; url: string; token: string; keys?: string } | null>(null), [busy, setBusy] = useState(false), [all, setAll] = useState(false);
  const save = async (e: React.FormEvent) => { e.preventDefault(); if (busy || !add) return; setBusy(true); try { const r = await api<{ models: number }>("/api/providers", { body: { name: add.name, url: add.url, token: add.token } }); forget(); setAdd(null); await reload(); toast.ok(t(`انربط. صار عندك ${r.models} نموذج منه`, `Connected: ${r.models} models`)); } catch (x) { toast.err(x); } setBusy(false); };
  const drop = async (p: P) => { if (!(await ask({ title: t(`فك ربط ${p.name}؟`, `Disconnect ${p.name}?`), body: t("بينحذف المفتاح من عنا. المحادثات اللي عليه بتضل، وبتختارلها نموذج تاني.", "The saved key is deleted. Its chats stay; choose another model for them."), yes: t("فك الربط", "Disconnect"), danger: true }))) return; try { await api(`/api/providers?id=${p.id}`, { method: "DELETE" }); forget(); await reload(); } catch (e) { toast.err(e); } };
  const left = LIST.filter((l) => !data?.providers.some((p) => p.url === l.url)), shown = all ? left : left.slice(0, 4);
  return (
    <section className="mt-9">
      <h2 className="text-[19px] font-bold">{t("نماذج ذكاء ثانية", "Other AI models")}</h2>
      <p className="mb-4 mt-1 text-[14px] leading-7 text-muted">{t("اربط مفتاحك من أي مزوّد، وبتطلع نماذجه بقائمة النماذج بالمحادثة وبالاستوديو. الحساب بينخصم من رصيدك عند المزوّد.", "Connect your key from any provider and its models appear in chat and Studio. Usage is billed to your account there.")}</p>
      {error && !data ? <Problem error={error} retry={reload} /> : !data ? <Rows n={2} h={68} /> : <div className="space-y-3">
        {data.providers.length > 0 && <div className="card divide-y divide-white/[.07] overflow-hidden">{data.providers.map((p) => <div key={p.id} className="flex items-center gap-3 px-4 py-3"><Tile name={p.name} on /><span className="min-w-0 flex-1"><b dir="auto" className="block truncate text-[15.5px] rtl:text-right">{p.name}</b><span dir="ltr" className="block truncate text-start font-mono text-[12px] text-muted">{new URL(p.url).hostname}</span></span><button className="min-h-[44px] shrink-0 px-2 text-[14px] font-semibold text-muted" onClick={() => void drop(p)}>{t("فك الربط", "Disconnect")}</button></div>)}</div>}
        <div className="card divide-y divide-white/[.07] overflow-hidden">
          {shown.map((l) => <button key={l.url} className="row py-3" onClick={() => { buzz(); setAdd({ name: l.name, url: l.url, token: "", keys: l.keys }); }}><Tile name={l.name} /><span className="min-w-0 flex-1"><b dir="ltr" className="block truncate text-start text-[15.5px]">{l.name}</b><span className="block truncate text-[13px] text-muted">{ar ? l.ar : l.en}</span></span><span className="chip min-h-[30px] bg-glow/15 px-3 text-[13px] text-[#ff8096]">{t("اربط", "Connect")}</span></button>)}
          {left.length > 4 && !all && <button className="row justify-center font-semibold text-muted" onClick={() => setAll(true)}>{t(`كل المزوّدين (${left.length})`, `All providers (${left.length})`)}<ChevronDown size={17} /></button>}
        </div>
        <button className="btn-soft w-full" onClick={() => setAdd({ name: "", url: "", token: "" })}><Plus size={18} />{t("مزوّد تاني برابطه", "Another provider by address")}</button>
      </div>}
      <Sheet open={!!add} onClose={() => setAdd(null)} title={add?.keys ? t(`ربط ${add.name}`, `Connect ${add.name}`) : t("مزوّد جديد", "New provider")}>{add && <form className="space-y-4" onSubmit={save}>
        {add.keys ? <><p className="text-[14.5px] leading-7 text-[#c4c8d1]">{t("افتح صفحة المفاتيح، اعمل مفتاح جديد، وانسخه هون.", "Open the keys page, create a key and paste it here.")}</p><a className="btn-soft w-full" target="_blank" rel="noreferrer" href={add.keys}><ExternalLink size={17} />{t("افتح صفحة المفاتيح", "Open the keys page")}</a></>
          : <><p className="text-[14px] leading-7 text-[#c4c8d1]">{t("بيزبط أي مزوّد متوافق مع OpenAI (chat completions). اربط بس مزوّد بتثق فيه: محادثاتك معه بتوصله.", "Any provider compatible with OpenAI's chat completions works. Connect only one you trust: it receives your chats with it.")}</p><Field label={t("الاسم", "Name")}><input className="field" dir="auto" required maxLength={40} value={add.name} onChange={(e) => setAdd({ ...add, name: e.target.value })} /></Field><Field label={t("الرابط الأساسي", "Base address")} hint={t("عادةً بيخلص بـ /v1", "Usually ends with /v1")}><input className="field text-left font-mono" dir="ltr" type="url" inputMode="url" required placeholder="https://api.example.com/v1" value={add.url} onChange={(e) => setAdd({ ...add, url: e.target.value })} /></Field></>}
        <Field label={t("المفتاح", "Key")} hint={t("بينحفظ مشفّر على السيرفر وما بيرجع للمتصفح.", "Stored encrypted on the server and never sent back.")}><input className="field text-left font-mono" dir="ltr" type="password" autoComplete="off" required minLength={8} value={add.token} onChange={(e) => setAdd({ ...add, token: e.target.value })} /></Field>
        <button className="btn-red w-full" disabled={busy}>{busy && <Spin />}{t("تحقق واربط", "Check and connect")}</button></form>}</Sheet>
    </section>
  );
}
