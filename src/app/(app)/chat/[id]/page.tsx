"use client";
import { use, useEffect, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { api, ApiError } from "@/components/api";
import { useT } from "@/components/i18n";
import { Problem, Sheet, useUi } from "@/components/ui";
import { ModelButton, ModelSheet, ParamsForm, useModels } from "@/components/Models";
import { Bar } from "@/components/Shell";
import Thread, { Hint } from "@/components/Thread";
import type { Conversation } from "@/lib/engine";
export default function Chat({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params), { t } = useT(), { toast } = useUi(), models = useModels(), [c, setC] = useState<Conversation | null>(null), [err, setErr] = useState<ApiError | null>(null), [pick, setPick] = useState(false), [opts, setOpts] = useState(false), [p, setP] = useState<Conversation["params"]>({}), [first, setFirst] = useState<string>();
  useEffect(() => { api<{ conversation: Conversation }>(`/api/conversations/${id}`).then((r) => { setC(r.conversation); const k = `nx:${id}`, v = sessionStorage.getItem(k); if (v) { sessionStorage.removeItem(k); setFirst(v); } }, setErr); }, [id]);
  const patch = async (b: object) => { try { const r = await api<{ conversation: Conversation }>(`/api/conversations/${id}`, { method: "PATCH", body: b }); setC((o) => o && { ...o, ...r.conversation }); } catch (e) { toast.err(e); } };
  return (
    <div className="flex h-[var(--vh,100dvh)] flex-col">
      <Bar back="/chat" title={c ? <ModelButton id={c.model} onClick={() => setPick(true)} /> : <span />}><button className="icon-btn" aria-label={t("إعدادات المحادثة", "Chat settings")} onClick={() => { setP(c?.params ?? {}); setOpts(true); }}><SlidersHorizontal size={20} /></button></Bar>
      {err ? <div className="p-4"><Problem error={err} /></div> : <Thread conversation={c} initial={first} onConversation={(x) => setC((o) => o && { ...o, ...x })} hint={<Hint title={t("كيف بقدر أساعدك؟", "How can I help?")} body={t("اكتب سؤالك أو أرفق صورة أو ملف.", "Ask a question, or attach an image or a file.")} picks={[t("اشرحلي الفرق بين SSR وSSG بمثال بسيط", "Explain SSR vs SSG with a simple example"), t("راجع هالكود واقترح تحسينات", "Review this code and suggest improvements"), t("ساعدني أخطط لفكرة تطبيق", "Help me plan an app idea")]} onPick={(s) => setFirst(s)} />} />}
      {c && <ModelSheet open={pick} onClose={() => setPick(false)} value={c.model} onPick={(m) => patch({ model: m })} />}
      <Sheet open={opts} onClose={() => setOpts(false)} title={t("إعدادات المحادثة", "Chat settings")} foot={<button className="btn-red w-full" onClick={() => { void patch({ params: p }); setOpts(false); }}>{t("احفظ", "Save")}</button>}><ParamsForm model={models.find(c?.model)} value={p} onChange={setP} /></Sheet>
    </div>
  );
}
