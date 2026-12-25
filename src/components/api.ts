"use client";
import { useCallback, useEffect, useRef, useState } from "react";
export class ApiError extends Error { constructor(public code: string, public detail?: string) { super(code); } }
export async function api<T = unknown>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  let r: Response;
  try { r = await fetch(path, { method: init?.method ?? (init?.body ? "POST" : "GET"), headers: init?.body ? { "Content-Type": "application/json" } : undefined, body: init?.body ? JSON.stringify(init.body) : undefined }); } catch { throw new ApiError("network"); }
  const b = await r.json().catch(() => null);
  if (!r.ok) { if (r.status === 401 && b?.error === "signin" && !location.pathname.startsWith("/login")) location.href = "/login"; throw new ApiError(b?.error ?? "server", b?.detail); }
  return b as T;
}
/** Newline-delimited JSON, one event at a time. Resolves when the response ends. */
export async function stream<T>(path: string, body: unknown, on: (e: T) => void, signal?: AbortSignal) {
  let r: Response;
  try { r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal }); } catch (e) { if (signal?.aborted) return; throw new ApiError("network"); }
  if (!r.ok || !r.body) { const b = await r.json().catch(() => null); throw new ApiError(b?.error ?? "server", b?.detail); }
  const rd = r.body.getReader(), dec = new TextDecoder(); let buf = "";
  try { for (;;) { const { done, value } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i; while ((i = buf.indexOf("\n")) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (l) on(JSON.parse(l) as T); } } }
  catch { if (!signal?.aborted) throw new ApiError("network"); }
}
const mem = new Map<string, unknown>();
/** Shows the last known answer at once, then refreshes it. */
export function useApi<T>(path: string | null) {
  const [data, set] = useState<T | null>(() => (path ? (mem.get(path) as T) ?? null : null)), [error, setError] = useState<ApiError | null>(null), [loading, setLoading] = useState(!!path);
  const cur = useRef(path); cur.current = path;
  const reload = useCallback(async () => { if (!path) return; setLoading(true); try { const d = await api<T>(path); mem.set(path, d); if (cur.current === path) { set(d); setError(null); } } catch (e) { if (cur.current === path) setError(e as ApiError); } finally { if (cur.current === path) setLoading(false); } }, [path]);
  useEffect(() => { set(path ? (mem.get(path) as T) ?? null : null); setError(null); void reload(); }, [path, reload]);
  return { data, error, loading, reload, set };
}
export const forget = () => mem.clear();
