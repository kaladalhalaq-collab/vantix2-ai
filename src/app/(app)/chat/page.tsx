"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDeferredValue, useState } from "react";
import { Archive, ArchiveRestore, Ellipsis, MessageCircle, Pencil, Pin, PinOff, Search, SquarePen, Trash2 } from "lucide-react";
import { api, useApi } from "@/components/api";
import { ago, plainModel, useT } from "@/components/i18n";
import { buzz, Empty, Problem, Rows, Seg, Sheet, Spin, useUi } from "@/components/ui";
import { Page } from "@/components/Shell";
import type { Conversation } from "@/lib/engine";
export default function Chats() {
  const { t, ar } = useT(), { toast, ask } = useUi(), nav = useRouter(), [q, setQ] = useState(""), dq = useDeferredValue(q.trim()), [tab, setTab] = useState<"0" | "1">("0"), [menu, setMenu] = useState<Conversation | null>(null), [name, setName] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const { data, error, reload } = useApi<{ conversations: Conversation[] }>(`/api/conversations?archived=${tab}${dq ? `&q=${encodeURIComponent(dq)}` : ""}`);
  const start = async () => { setBusy(true); buzz(); try { const r = await api<{ conversation: Conversation }>("/api/conversations", { body: {} }); nav.push(`/chat/${r.conversation.id}`); } catch (e) { toast.err(e); setBusy(false); } };
  const patch = async (b: object) => { const c = menu!; setMenu(null); setName(null); try { await api(`/api/conversations/${c.id}`, { method: "PATCH", body: b }); await reload(); } catch (e) { toast.err(e); } };
  const del = async () => { const c = menu!; setMenu(null); if (!(await ask({ title: t("حذف المحادثة؟", "Delete this chat?"), body: t("بتنحذف مع ملفاتها نهائياً.", "It's removed for good, with its files."), yes: t("احذف", "Delete"), danger: true }))) return; try { await api(`/api/conversations/${c.id}`, { method: "DELETE" }); await reload(); } catch (e) { toast.err(e); } };
  return (
    <Page title={t("المحادثات", "Chats")} action={<button className="btn-red" onClick={start} disabled={busy}>{busy ? <Spin /> : <SquarePen size={18} />}{t("جديدة", "New")}</button>}>
      <div className="relative mb-3"><Search size={19} className="absolute start-4 top-1/2 -translate-y-1/2 text-muted" /><input className="field ps-12" type="search" placeholder={t("ابحث بالمحادثات", "Search chats")} aria-label={t("بحث", "Search")} value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <div className="mb-4"><Seg<"0" | "1"> value={tab} onChange={setTab} label={t("القائمة", "List")} items={[["0", t("الحالية", "Active")], ["1", t("الأرشيف", "Archive")]]} /></div>
      {error && !data ? <Problem error={error} retry={reload} /> : !data ? <Rows n={6} h={62} /> : !data.conversations.length ? <Empty icon={<MessageCircle size={30} />} title={dq ? t("ما في نتائج", "No results") : tab === "1" ? t("الأرشيف فاضي", "The archive is empty") : t("ابدأ أول محادثة", "Start your first chat")} body={dq ? t("جرّب كلمة تانية.", "Try another word.") : undefined} /> : (
        <ul className="card divide-y divide-white/[.07]">{data.conversations.map((c) => <li key={c.id} className="flex items-center"><Link href={`/chat/${c.id}`} className="row min-w-0 flex-1 py-2.5">{c.pinned ? <Pin size={18} className="shrink-0 text-glow" /> : <MessageCircle size={18} className="shrink-0 text-muted" />}<span className="min-w-0 flex-1"><span dir="auto" className="block truncate font-semibold">{c.title || t("محادثة جديدة", "New chat")}</span><span className="block truncate text-[12.5px] text-muted">{ago(c.updated_at, ar)} <span dir="ltr">{plainModel(c.model)}</span></span></span></Link><button className="icon-btn text-muted" aria-label={t("خيارات", "Options")} onClick={() => setMenu(c)}><Ellipsis size={20} /></button></li>)}</ul>)}
      <Sheet open={!!menu} onClose={() => { setMenu(null); setName(null); }} title={menu?.title || t("محادثة", "Chat")}>
        {name !== null ? <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (name.trim()) void patch({ title: name }); }}><input autoFocus className="field" dir="auto" maxLength={160} value={name} onChange={(e) => setName(e.target.value)} aria-label={t("الاسم", "Name")} /><button className="btn-red w-full">{t("احفظ", "Save")}</button></form> : menu && (
          <div className="card divide-y divide-white/[.07]"><button className="row" onClick={() => setName(menu.title)}><Pencil size={19} />{t("غيّر الاسم", "Rename")}</button><button className="row" onClick={() => patch({ pinned: !menu.pinned })}>{menu.pinned ? <PinOff size={19} /> : <Pin size={19} />}{menu.pinned ? t("شيل التثبيت", "Unpin") : t("ثبّت فوق", "Pin")}</button><button className="row" onClick={() => patch({ archived: !menu.archived })}>{menu.archived ? <ArchiveRestore size={19} /> : <Archive size={19} />}{menu.archived ? t("رجّع من الأرشيف", "Restore") : t("أرشف", "Archive")}</button><button className="row text-[#ff8096]" onClick={del}><Trash2 size={19} />{t("احذف", "Delete")}</button></div>)}
      </Sheet>
    </Page>
  );
}
