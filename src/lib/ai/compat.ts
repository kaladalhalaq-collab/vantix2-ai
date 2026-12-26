import "server-only";
import { randomBytes } from "node:crypto";
import { adminDb } from "../db";
import { env } from "../env";
import { HttpError } from "../http";
import { open, seal } from "../crypto";
import { connectorUrl, guardedAi } from "../safe-fetch";
import type { Block, ModelInfo, Provider, Turn, ToolDef, Usage } from "./types";

/** Any service that speaks the "chat completions" format: OpenAI, Gemini, OpenRouter, Grok, DeepSeek, Mistral, Groq and the rest. Each member brings their own key. */
export type ProviderRow = { id: string; user_id: string; name: string; url: string; secret: string; created_at: string };
const T = () => adminDb().from("nx_providers"), bound = (r: { user_id: string; id: string }) => `${r.user_id}:provider:${r.id}`;
export async function providerRows(user: string): Promise<ProviderRow[]> { const { data, error } = await T().select("id,user_id,name,url,secret,created_at").eq("user_id", user).order("created_at"); if (error) throw new HttpError(500, "schema3"); return data as ProviderRow[]; }
const cleanUrl = (v: unknown) => { const u = connectorUrl(v); if (!u) throw new HttpError(400, "mcp_url"); return u.href.replace(/\/(chat\/completions|models)?\/?$/, ""); };

type Raw = { id?: string; name?: string; created?: number; context_length?: number; context_window?: number; architecture?: { input_modalities?: string[]; output_modalities?: string[] }; top_provider?: { max_completion_tokens?: number | null }; pricing?: { prompt?: string; completion?: string } };
const NOT_CHAT = /embed|whisper|tts|speech|audio|realtime|transcri|moderation|dall-e|gpt-image|imagen|veo|image-|-image|rerank|guard|ocr|aqa|babbage|davinci|lyria|sora/i;
const fail = async (r: Response, name: string): Promise<HttpError> => {
  const t = (await r.text().catch(() => "")).slice(0, 4000); let m = t; try { const j = JSON.parse(t), e = Array.isArray(j) ? j[0]?.error : j.error ?? j; m = String(e?.message ?? e?.detail ?? t); } catch { /* not JSON */ }
  m = `${name}: ${m.replace(/\b(sk|key|gsk|xai|AIza)[-_A-Za-z0-9]{12,}/g, "[key]").replace(/<[^>]+>/g, " ").trim().slice(0, 300)}`;
  if (r.status === 401 || r.status === 403) return new HttpError(502, "px_key", m); if (r.status === 402) return new HttpError(402, "px_credit", m); if (r.status === 429) return new HttpError(429, /quota|billing|credit|insufficient/i.test(m) ? "px_credit" : "px_rate", m);
  if (/context|too long|maximum.*tokens/i.test(m) && r.status < 500) return new HttpError(400, "ai_context"); if (r.status === 404) return new HttpError(400, "ai_model", m);
  return new HttpError(r.status >= 500 ? 502 : 400, r.status >= 500 ? "px_down" : "px_bad", m);
};
const call = async (url: string, init: RequestInit, name: string): Promise<Response> => { try { return await guardedAi(url, init); } catch (e) { if (init.signal?.aborted) throw e; if (e instanceof HttpError) throw e; throw new HttpError(502, "px_down", name); } };

const lists = new Map<string, { at: number; list: ModelInfo[] }>();
export const forgetModels = (id: string) => lists.delete(id);
export const modelsFrom = (r: Pick<ProviderRow, "id" | "name">, raw: Raw[]): ModelInfo[] => raw.filter((m) => m.id && !NOT_CHAT.test(m.id) && (!m.architecture?.output_modalities || m.architecture.output_modalities.includes("text"))).map((m) => {
  const inp = Number(m.pricing?.prompt) * 1e6, out = Number(m.pricing?.completion) * 1e6, id = m.id!.replace(/^models\//, "");
  return { id: `x:${r.id}:${m.id}`, provider: r.id, from: r.name, name: m.name ?? id, line: null, createdAt: m.created ? new Date(m.created * 1000).toISOString() : "", lifecycle: "active", retiresAt: null, maxInput: m.context_length ?? m.context_window ?? null, maxOutput: m.top_provider?.max_completion_tokens ?? null, images: m.architecture?.input_modalities ? m.architecture.input_modalities.includes("image") : true, pdf: false, efforts: [], thinking: false, price: Number.isFinite(inp) && Number.isFinite(out) && inp >= 0 && out >= 0 ? { in: +inp.toFixed(4), out: +out.toFixed(4) } : null };
}).sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.name.localeCompare(b.name));

/** Our blocks as chat-completions messages. */
export function toMessages(system: string, turns: Turn[], o: { reasoning?: boolean; gemini?: boolean } = {}): unknown[] {
  const out: unknown[] = [{ role: "system", content: system }];
  const user = (b: Block[]) => { const parts = b.flatMap((x): unknown[] => x.type === "text" ? [{ type: "text", text: x.text }] : x.type === "image" ? [{ type: "image_url", image_url: { url: `data:${(x.source as { media_type: string }).media_type};base64,${(x.source as { data: string }).data}` } }] : x.type === "document" ? [{ type: "text", text: `[A PDF named ${String(x.title ?? "file")} was attached earlier; this model can't read it]` }] : []); if (parts.length) out.push({ role: "user", content: parts.every((p) => (p as { type: string }).type === "text") ? parts.map((p) => (p as { text: string }).text).join("\n\n") : parts }); };
  for (const t of turns) {
    if (t.role === "user") { for (const r of t.content.filter((b) => b.type === "tool_result")) out.push({ role: "tool", tool_call_id: r.tool_use_id, content: typeof r.content === "string" ? r.content : (r.content as Block[]).filter((b) => b.type === "text").map((b) => b.text).join("\n") || "See the pictures below." }); user([...t.content.filter((b) => b.type === "tool_result" && Array.isArray(b.content)).flatMap((b) => (b.content as Block[]).filter((x) => x.type === "image")), ...t.content.filter((b) => b.type !== "tool_result")]); continue; }
    const text = t.content.filter((b) => b.type === "text").map((b) => b.text).join("\n\n"), calls = t.content.filter((b) => b.type === "tool_use"), think = o.reasoning ? t.content.filter((b) => b.type === "thinking").map((b) => b.thinking).join("\n") : "";
    if (text || calls.length) out.push({ role: "assistant", content: text || null, ...(think ? { reasoning_content: think } : {}), ...(calls.length ? { tool_calls: calls.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: JSON.stringify(c.input ?? {}) }, ...(c.extra ? { extra_content: c.extra } : o.gemini ? { extra_content: { google: { thought_signature: "skip_thought_signature_validator" } } } : {}) })) } : {}) });
  }
  return out;
}
const toTools = (l: ToolDef[]) => l.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.input_schema } }));
type Delta = { content?: string | null; reasoning_content?: string; reasoning?: string; tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: string }; extra_content?: unknown }[] };
type Chunk = { model?: string; choices?: { delta?: Delta; finish_reason?: string | null }[]; usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } } | null; error?: { message?: string } };

export function compat(r: ProviderRow): Provider {
  const key = () => { try { return open(r.secret, bound(r), env.secret); } catch { throw new HttpError(502, "px_key", r.name); } };
  const head = () => ({ Authorization: `Bearer ${key()}`, "Content-Type": "application/json", Accept: "application/json" });
  return {
    id: r.id, name: r.name, ready: () => true,
    async models() {
      const hit = lists.get(r.id); if (hit && Date.now() - hit.at < 600_000) return hit.list;
      const res = await call(`${r.url}/models`, { headers: head(), signal: AbortSignal.timeout(20_000) }, r.name); if (!res.ok) throw await fail(res, r.name);
      const j = await res.json().catch(() => null) as { data?: Raw[] } | Raw[] | null, raw = Array.isArray(j) ? j : j?.data; if (!Array.isArray(raw)) throw new HttpError(400, "px_bad", r.name);
      const list = modelsFrom(r, raw); lists.set(r.id, { at: Date.now(), list }); return list;
    },
    async stream({ model, system, turns, params, tools, signal, onEvent }) {
      const host = new URL(r.url).hostname, max = Math.min(params.maxTokens ?? 16_000, model.maxOutput ?? 16_000);
      const body: Record<string, unknown> = { model: model.id.slice(`x:${r.id}:`.length), stream: true, stream_options: { include_usage: true }, messages: toMessages(system, turns, { reasoning: host.endsWith("deepseek.com"), gemini: host === "generativelanguage.googleapis.com" }), [host === "api.openai.com" ? "max_completion_tokens" : "max_tokens"]: max, ...(tools?.length ? { tools: toTools(tools) } : {}) };
      const usage: Usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }; let text = "", think = "", stop = "", served = model.id;
      const calls: { id: string; name: string; args: string; extra?: unknown }[] = [];
      const done = (s: string) => ({ content: [...(think ? [{ type: "thinking", thinking: think }] : []), ...(text.trim() ? [{ type: "text", text }] : []), ...(s === "stopped" ? [] : calls.filter((c) => c.name).map((c): Block => { let input: unknown = {}; try { input = JSON.parse(c.args || "{}"); } catch { input = { _unreadable: c.args.slice(0, 500) }; } return { type: "tool_use", id: c.id, name: c.name, input: input && typeof input === "object" && !Array.isArray(input) ? input : {}, ...(c.extra ? { extra: c.extra } : {}) }; }))] as Block[], stop: s, usage: usage.output ? usage : { ...usage, output: Math.ceil((text.length + think.length) / 3) }, model: served });
      try {
        let res: Response | null = null;
        // services differ on a few optional fields: drop or rename the one that was refused and try again
        for (let i = 0; i < 4; i++) {
          res = await call(`${r.url}/chat/completions`, { method: "POST", headers: { ...head(), Accept: "text/event-stream" }, body: JSON.stringify(body), signal }, r.name); if (res.ok) break;
          const e = await fail(res, r.name), m = e.detail ?? "";
          if (e.status !== 400 && res.status !== 422) throw e;
          if (/stream_options/.test(m) && body.stream_options) delete body.stream_options;
          else if (/max_completion_tokens/.test(m) && body.max_tokens) { body.max_completion_tokens = body.max_tokens; delete body.max_tokens; }
          else if (/max_tokens|max_completion_tokens|maximum.*output/i.test(m) && Number(body.max_tokens ?? body.max_completion_tokens) > 4096) { for (const k of ["max_tokens", "max_completion_tokens"]) if (body[k]) body[k] = 4096; }
          else throw e;
          res = null;
        }
        if (!res?.body) throw new HttpError(502, "px_down", r.name);
        const dec = new TextDecoder(); let buf = "";
        const line = (l: string) => {
          if (!l.startsWith("data:")) return; const d = l.slice(5).trim(); if (!d || d === "[DONE]") return; let c: Chunk; try { c = JSON.parse(d); } catch { return; }
          if (c.error) throw new HttpError(502, "px_bad", `${r.name}: ${String(c.error.message ?? "").slice(0, 300)}`);
          if (c.usage) { const hit = c.usage.prompt_tokens_details?.cached_tokens ?? 0; usage.input = Math.max(0, (c.usage.prompt_tokens ?? 0) - hit); usage.cacheRead = hit; usage.output = c.usage.completion_tokens ?? 0; }
          const ch = c.choices?.[0]; if (!ch) return; const x = ch.delta ?? {}, th = x.reasoning_content ?? x.reasoning;
          if (th) { think += th; onEvent({ type: "thinking", text: th }); } if (x.content) { text += x.content; onEvent({ type: "text", text: x.content }); }
          for (const [n, k] of (x.tool_calls ?? []).entries()) { const at = k.index ?? (k.id ? calls.length : Math.max(0, calls.length - 1 + n)); const fresh = !calls[at]; const s = (calls[at] ??= { id: "", name: "", args: "" }); if (fresh) s.id = k.id && /^[a-zA-Z0-9_-]{1,64}$/.test(k.id) ? k.id : `call_${randomBytes(12).toString("hex")}`; if (k.extra_content) s.extra = k.extra_content; if (k.function?.name && !s.name) { s.name = k.function.name; onEvent({ type: "tool_start", id: s.id, name: s.name }); } s.args += k.function?.arguments ?? ""; }
          if (ch.finish_reason) stop = ch.finish_reason;
        };
        for await (const part of res.body as unknown as AsyncIterable<Uint8Array>) { buf += dec.decode(part, { stream: true }); let i; while ((i = buf.indexOf("\n")) >= 0) { line(buf.slice(0, i).trim()); buf = buf.slice(i + 1); } }
        if (buf.trim()) line(buf.trim());
        const cut = stop === "length"; if (cut) calls.length = 0;
        return done(calls.length ? "tool_use" : cut ? "max_tokens" : stop === "content_filter" ? "refusal" : "end_turn");
      } catch (e) { if (signal.aborted) return done("stopped"); if (e instanceof HttpError) throw e; throw new HttpError(502, "px_down", r.name); }
    },
  };
}
export async function addProvider(user: string, name: string, url: string, token: string): Promise<{ id: string; models: number }> {
  const { count, error: e0 } = await T().select("id", { count: "exact", head: true }).eq("user_id", user); if (e0) throw new HttpError(500, "schema3"); if ((count ?? 0) >= 12) throw new HttpError(400, "px_many");
  const id = crypto.randomUUID(), row: ProviderRow = { id, user_id: user, name, url: cleanUrl(url), secret: seal(token, bound({ user_id: user, id }), env.secret), created_at: "" };
  // OpenRouter shows its model list to anyone, so its key is checked on its own address
  if (new URL(row.url).hostname.endsWith("openrouter.ai")) { const k = await call(`${row.url}/key`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20_000) }, name); if (!k.ok) throw await fail(k, name); }
  const list = await compat(row).models(); if (!list.length) throw new HttpError(400, "px_none"); // the key is proved before it is kept
  const { error } = await T().insert({ id, user_id: user, name, url: row.url, secret: row.secret }); if (error) throw new HttpError(error.code === "23505" ? 409 : 500, error.code === "23505" ? "mcp_name" : "schema3");
  return { id, models: list.length };
}
export async function dropProvider(user: string, id: string) { await T().delete().eq("user_id", user).eq("id", id); lists.delete(id); }
