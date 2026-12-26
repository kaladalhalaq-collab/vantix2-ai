import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { MessageParam, MessageCreateParamsStreaming, Tool } from "@anthropic-ai/sdk/resources/messages";
import { env } from "../env";
import { HttpError } from "../http";
import { rateOf } from "./pricing";
import type { Block, Effort, ModelInfo, Provider, Result, Usage } from "./types";

let client: Anthropic | null = null;
const api = () => { if (!env.anthropicKey) throw new HttpError(503, "nokey"); return (client ??= new Anthropic({ apiKey: env.anthropicKey, maxRetries: 2 })); };
/** Run by Anthropic, inside the same request. */
const WEB = [{ type: "web_search_20250305", name: "web_search", max_uses: 5 }, { type: "web_fetch_20250910", name: "web_fetch", max_uses: 5, max_content_tokens: 25_000 }] as unknown as Tool[];
const EFFORTS: Effort[] = ["low", "medium", "high", "xhigh", "max"];

/** The API's own message, in our error codes. Never includes the key or the request. */
export function toHttp(e: unknown): HttpError {
  if (e instanceof HttpError) return e;
  if (e instanceof Anthropic.APIUserAbortError) return new HttpError(499, "aborted");
  if (e instanceof Anthropic.APIConnectionError) return new HttpError(502, "ai_down");
  if (e instanceof Anthropic.APIError) {
    const m = (e.error as { error?: { message?: string } } | undefined)?.error?.message ?? "";
    if (e.status === 401 || e.status === 403) return new HttpError(502, "ai_key");
    if (e.status === 404) return new HttpError(400, "ai_model", m);
    if (e.status === 429) return new HttpError(429, "ai_rate");
    if (e.status === 413 || /prompt is too long|context/i.test(m)) return new HttpError(400, "ai_context");
    if (/credit balance/i.test(m)) return new HttpError(402, "ai_credit");
    if (e.status && e.status >= 500) return new HttpError(502, "ai_busy");
    return new HttpError(400, "ai_bad", m.slice(0, 300));
  }
  return new HttpError(502, "ai_down");
}

let cached: { at: number; list: ModelInfo[] } | null = null;
export const anthropic: Provider = {
  id: "anthropic", name: "Anthropic", ready: () => !!env.anthropicKey,
  /** Exactly what this API key can use, from the Models API. Cached for 10 minutes. Nothing is hardcoded. */
  async models() {
    if (cached && Date.now() - cached.at < 600_000) return cached.list;
    try {
      const list: ModelInfo[] = [];
      for await (const m of api().models.list({ limit: 100 })) {
        const c = m.capabilities;
        const price = rateOf(m.id);
        list.push({ price: price && { in: price.in, out: price.out }, id: m.id, provider: "anthropic", name: m.display_name, line: m.line ?? null, createdAt: m.created_at, lifecycle: m.lifecycle ?? "active", retiresAt: m.retires_at ?? null, maxInput: m.max_input_tokens ?? null, maxOutput: m.max_tokens ?? null,
          images: c?.image_input?.supported ?? false, pdf: c?.pdf_input?.supported ?? false, web: c?.server_tools?.web_search?.supported ?? false, thinking: c?.thinking?.types?.adaptive?.supported ?? false,
          efforts: c?.effort?.supported ? EFFORTS.filter((x) => (c.effort as unknown as Record<string, { supported?: boolean } | undefined>)[x]?.supported) : [] });
      }
      cached = { at: Date.now(), list };
      return list;
    } catch (e) { throw toHttp(e); }
  },
  async stream({ model, system, turns, params, tools, web, signal, onEvent }): Promise<Result> {
    const cap = model.maxOutput ?? 8192, effort = params.effort ?? "medium"; // left on automatic, the API would use high
    // The API ties a reasoning block to everything sent before it. Our instructions, file list and tools change between requests, so it is told to leave out the blocks that no longer match.
    const binding = { type: "adaptive", display: "summarized", block_binding: { prefix_mismatch_behavior: "drop_block" } } as unknown as MessageCreateParamsStreaming["thinking"];
    const body: MessageCreateParamsStreaming = {
      model: model.id, stream: true, max_tokens: Math.max(256, Math.min(params.maxTokens ?? 16000, cap)), system, messages: turns as unknown as MessageParam[], cache_control: { type: "ephemeral" },
      ...(tools?.length || web ? { tools: [...((tools ?? []) as unknown as Tool[]), ...(web ? WEB : [])] } : {}),
      ...(model.thinking ? { thinking: binding } : {}),
      ...(model.efforts.includes(effort) ? { output_config: { effort } } : {}),
    };
    const usage = (u?: { input_tokens?: number | null; output_tokens?: number | null; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null; server_tool_use?: { web_search_requests?: number | null } | null }): Usage => ({ input: u?.input_tokens ?? 0, output: u?.output_tokens ?? 0, cacheRead: u?.cache_read_input_tokens ?? 0, cacheWrite: u?.cache_creation_input_tokens ?? 0, searches: u?.server_tool_use?.web_search_requests ?? 0 });
    let partial = "", seen: Parameters<typeof usage>[0];
    const run = (b: MessageCreateParamsStreaming, bound: boolean) => {
    const s = api().messages.stream(b, { signal, ...(bound ? { headers: { "anthropic-beta": "thinking-binding-controls-2026-08-01" } } : {}) });
    s.on("text", (text) => { partial += text; onEvent({ type: "text", text }); });
    s.on("thinking", (text) => onEvent({ type: "thinking", text }));
    s.on("streamEvent", (ev) => { if (ev.type === "message_start") seen = ev.message.usage; if (ev.type === "content_block_start" && (ev.content_block.type === "tool_use" || ev.content_block.type === "server_tool_use")) onEvent({ type: "tool_start", id: ev.content_block.id, name: ev.content_block.name }); });
    return s.finalMessage(); };
    try {
      const m = await run(body, model.thinking).catch((e) => {
        // web search is switched off for this API key: answer without it
        if (web && !signal.aborted && !partial && e instanceof Anthropic.APIError && e.status === 400 && /web[_ ](search|fetch)/i.test(e.message)) return run({ ...body, tools: tools?.length ? tools as unknown as Tool[] : undefined }, model.thinking);
        // still refused over old reasoning: send the conversation without any of it, once
        if (signal.aborted || partial || !(e instanceof Anthropic.APIError) || e.status !== 400 || !/thinking|signature|block_binding/i.test(e.message)) throw e;
        const clean = turns.map((t) => ({ ...t, content: t.content.filter((x) => x.type !== "thinking" && x.type !== "redacted_thinking") })).filter((t) => t.content.length);
        return run({ ...body, messages: clean as unknown as MessageParam[], ...(model.thinking ? { thinking: { type: "adaptive", display: "summarized" } } : {}) }, false);
      });
      return { content: m.content as unknown as Block[], stop: m.stop_reason ?? "end_turn", usage: usage(m.usage), model: m.model };
    } catch (e) {
      // stopped by the user: keep the text that already arrived
if (signal.aborted) return { content: partial.trim() ? [{ type: "text", text: partial }] : [], stop: "stopped", usage: { ...usage(seen), output: Math.ceil(partial.length / 3) }, model: model.id };
      throw toHttp(e);
    }
  },
};
