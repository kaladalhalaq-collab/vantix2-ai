"use client";
import { useCallback, useEffect, useState } from "react";
import { BellRing, X } from "lucide-react";
import { api, ApiError } from "./api";
import { useT } from "./i18n";
import { buzz, Spin, useUi } from "./ui";
type S = "none" | "ask" | "on" | "off";
const able = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const bytes = (k: string) => Uint8Array.from(atob(k.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
/** This device's side of "tell me when the work is done". */
export function useNotify() {
  const { lang } = useT(), { toast } = useUi(), [state, setState] = useState<S>("none"), [busy, setBusy] = useState(false);
  const read = useCallback(async () => { if (!able()) return setState("none"); if (Notification.permission === "denied") return setState("off"); const r = await navigator.serviceWorker.getRegistration(), s = await r?.pushManager.getSubscription(); setState(s && Notification.permission === "granted" ? "on" : "ask"); }, []);
  useEffect(() => { void read().catch(() => {}); }, [read]);
  const turn = async (on: boolean) => {
    if (busy) return; setBusy(true); buzz();
    try {
      if (!on) { const s = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription(); if (s) { await api("/api/push", { method: "DELETE", body: { endpoint: s.endpoint } }); await s.unsubscribe(); } }
      else {
        if ((await Notification.requestPermission()) !== "granted") { if (Notification.permission === "denied") throw new ApiError("push_off"); return; }
        const { key } = await api<{ key: string }>("/api/push"); await navigator.serviceWorker.register("/sw.js"); const r = await navigator.serviceWorker.ready, k = bytes(key);
        let s = await r.pushManager.getSubscription(); const had = s?.options.applicationServerKey; if (s && had && btoa(String.fromCharCode(...new Uint8Array(had))) !== btoa(String.fromCharCode(...k))) { await s.unsubscribe(); s = null; }
        s ??= await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: k }).catch(() => { throw new ApiError("push_bad"); });
        await api("/api/push", { body: { subscription: s.toJSON(), lang } }); await api("/api/push", { body: { test: true } });
      }
    } catch (e) { toast.err(e); } finally { setBusy(false); await read().catch(() => {}); }
  };
  return { state, busy, turn };
}
/** Offered where it matters: while work is running, until it is on or put away. */
export function NotifyCard() {
  const { t } = useT(), n = useNotify(), [gone, setGone] = useState(true);
  useEffect(() => { try { setGone(localStorage.getItem("nx_bell") === "1"); } catch { setGone(false); } }, []);
  if (gone || n.state !== "ask") return null;
  return <div className="card flex items-center gap-3 p-2.5 ps-4"><BellRing size={19} className="shrink-0 text-glow" /><span className="min-w-0 flex-1 text-[14px] leading-6">{t("اطلع براحتك، الشغل بيكمل. بدك إشعار لما يخلص؟", "You can leave; the work goes on. Want a notice when it's done?")}</span><button className="btn-red min-h-[44px] px-3.5 text-[14px]" disabled={n.busy} onClick={() => void n.turn(true)}>{n.busy ? <Spin size={16} /> : t("فعّل", "Turn on")}</button><button className="icon-btn -mx-1 text-muted" aria-label={t("إخفاء", "Hide")} onClick={() => { setGone(true); try { localStorage.setItem("nx_bell", "1"); } catch { /* this visit only */ } }}><X size={17} /></button></div>;
}
