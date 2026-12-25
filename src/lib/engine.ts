import "server-only";
import { adminDb, audit, userDb, type Me } from "./db";
import { HttpError, errorBody, uuid } from "./http";
import { fit, normalize } from "./ai/context";
import { providerOf, resolveModel } from "./ai/registry";
import { checkAllowance, track } from "./ai/usage";
import type { Block, Params } from "./ai/types";
import { execute, slim, systemPrompt, toolUses, TOOLS, verdict } from "./agent";
import { canRun } from "./sandbox";
import { openWorkspace, touch, type Workspace } from "./workspace";

export type Conversation = { id: string; user_id: string; project_id: string | null; kind: "chat" | "agent"; title: string; model: string; params: Params; pinned: boolean; archived: boolean; created_at: string; updated_at: string };
export type ToolState = { ok?: boolean; text?: string; change?: ReturnType<typeof slim>; denied?: boolean };
export type Message = { id: string; seq: number; role: "user" | "assistant"; content: Block[]; meta: { model?: string; stop?: string; tools?: Record<string, ToolState>; pending?: string[]; results?: boolean; dropped?: number }; created_at: string };
export type ClientEvent =
  | { t: "user"; message: Message } | { t: "text"; v: string } | { t: "thinking"; v: string } | { t: "message"; message: Message } | { t: "tool"; id: string; name: string } | { t: "out"; id: string; v: string }
  | { t: "result"; id: string; state: ToolState } | { t: "approve"; ids: string[] } | { t: "title"; v: string } | { t: "trim"; n: number } | { t: "error"; code: string; detail?: string } | { t: "done"; why: "end" | "approve" | "continue" | "stopped" | "limit" | "refusal" };
export type Ask = { conversationId: unknown; action: unknown; text?: unknown; files?: unknown; messageId?: unknown; decisions?: unknown };

const COLS = "id,seq,role,content,meta,created_at", STEP_MAX = 40, TIME_MAX = 225_000;
const files = new Map<string, Block>();
/** A stored attachment as the provider's content block. Read through the user's own storage access. */
async function load(b: Block): Promise<Block> {
  if (b.type !== "nx_file") return b;
  const path = String(b.path), hit = files.get(path); if (hit) return hit;
  const { data } = await (await userDb()).storage.from("nx-files").download(path);
  if (!data) return { type: "text", text: `[The attachment ${String(b.name)} is no longer available]` };
  const media = String(b.media), buf = Buffer.from(await data.arrayBuffer());
  const out: Block = media.startsWith("image/") ? { type: "image", source: { type: "base64", media_type: media, data: buf.toString("base64") } }
    : media === "application/pdf" ? { type: "document", title: String(b.name), source: { type: "base64", media_type: media, data: buf.toString("base64") } }
    : { type: "text", text: `<file name="${String(b.name).replace(/"/g, "'")}">\n${buf.toString("utf8").slice(0, 400_000)}\n</file>` };
  files.set(path, out); while (files.size > 12) files.delete(files.keys().next().value!);
  return out;
}
const CHAT_SYSTEM = `You are the assistant inside NEXUS AI, an app for chatting and building software. Answer in the language the user writes in (Arabic dialects included). Lead with the answer, keep it as short as the question allows, and use Markdown; put code in fenced blocks with the language named. Say when you are not sure. In this chat you cannot open repositories, run code or browse the web; for work on real project files, point the user to Developer Studio.`;

/** Runs one request to the end, emitting events as they happen. Everything the user sees is also saved. */
export async function converse(me: Me, ask: Ask, signal: AbortSignal, emit: (e: ClientEvent) => void) {
  const db = await userDb(), id = uuid(ask.conversationId), t0 = Date.now();
  const { data: conv } = await db.from("nx_conversations").select("*").eq("id", id).maybeSingle() as { data: Conversation | null };
  if (!conv) throw new HttpError(404, "conversation");
  const model = await resolveModel(conv.model);
  await checkAllowance(me);
  const lock = await adminDb().rpc("nx_lock", { p_user: me.id, p_conv: id, p_seconds: 300 });
  if (lock.error) throw new HttpError(500, "schema");
  if (!lock.data) throw new HttpError(409, "busy");
  try {
    const list = async () => { const { data, error } = await db.from("nx_messages").select(COLS).eq("conversation_id", id).order("seq"); if (error) throw new HttpError(500, "schema"); return data as Message[]; };
    const add = async (role: Message["role"], content: Block[], meta: Message["meta"] = {}) => { const { data, error } = await db.from("nx_messages").insert({ conversation_id: id, user_id: me.id, role, content, meta }).select(COLS).single(); if (error) throw new HttpError(400, "save", error.message); return data as Message; };
    const setMeta = async (m: Message) => { await db.from("nx_messages").update({ meta: m.meta }).eq("id", m.id); };
    let rows = await list();

    // ── what the user asked for
    const action = ask.action;
    if (action === "send" || action === "edit") {
      const text = typeof ask.text === "string" ? ask.text.trim().slice(0, 200_000) : "";
      const att = (Array.isArray(ask.files) ? ask.files : []).slice(0, 8).flatMap((f): Block[] => { const x = f as Record<string, unknown>; return typeof x.path === "string" && x.path.startsWith(`${me.id}/`) && !x.path.includes("..") ? [{ type: "nx_file", path: x.path, name: String(x.name ?? "file").slice(0, 120), media: String(x.media ?? ""), size: Number(x.size) || 0 }] : []; });
      if (!text && !att.length) throw new HttpError(400, "empty");
      if (att.some((a) => String(a.media).startsWith("image/")) && !model.images) throw new HttpError(400, "no_images");
      if (att.some((a) => a.media === "application/pdf") && !model.pdf) throw new HttpError(400, "no_pdf");
      if (action === "edit") { const at = rows.find((r) => r.id === ask.messageId && r.role === "user" && !r.meta.results); if (!at) throw new HttpError(404, "message"); await db.from("nx_messages").delete().eq("conversation_id", id).gte("seq", at.seq); rows = rows.filter((r) => r.seq < at.seq); }
      const lastA = rows[rows.length - 1]; if (lastA?.meta.pending) { lastA.meta = { ...lastA.meta, pending: undefined }; await setMeta(lastA); }
      const m = await add("user", [...att, ...(text ? [{ type: "text", text }] : [])]); rows.push(m); emit({ t: "user", message: m });
      if (!conv.title) { const title = (text || String(att[0]?.name)).replace(/\s+/g, " ").slice(0, 70); conv.title = title; await db.from("nx_conversations").update({ title }).eq("id", id); emit({ t: "title", v: title }); }
    } else if (action === "regenerate") {
      const at = rows.findLast((r) => r.role === "user" && !r.meta.results); if (!at) throw new HttpError(400, "empty");
      await db.from("nx_messages").delete().eq("conversation_id", id).gt("seq", at.seq); rows = rows.filter((r) => r.seq <= at.seq);
    } else if (action !== "resume") throw new HttpError(400, "action");
    await db.from("nx_conversations").update({ updated_at: new Date().toISOString() }).eq("id", id);

    let w: Workspace | null = null, runs = false;
    if (conv.kind === "agent") { if (!conv.project_id) throw new HttpError(404, "project"); w = await openWorkspace(me, conv.project_id); await touch(conv.project_id); try { canRun(me); runs = true; } catch { /* the agent is told */ } }
    const tools = w ? (runs ? TOOLS : TOOLS.filter((t) => t.name !== "run_command")) : undefined;
    const custom = typeof conv.params.system === "string" ? conv.params.system.slice(0, 4000) : "";
    const system = `${w ? systemPrompt(w, runs) : CHAT_SYSTEM}${custom ? `\n\nThe user's own instructions for this conversation:\n${custom}` : ""}`;
    const decisions = (ask.decisions && typeof ask.decisions === "object" ? ask.decisions : {}) as Record<string, unknown>;

    // ── model → tools → model, until it is done, needs the user, or this request's time is up
    for (let step = 0; ; step++) {
      const last = rows[rows.length - 1];
      const calls = last?.role === "assistant" && w ? toolUses(last.content) : [];
      if (calls.length && last.meta.stop === "tool_use") {
        const states = { ...(last.meta.tools ?? {}) }, waiting: string[] = [];
        for (const c of calls) {
          if (states[c.id]) continue;
          if (signal.aborted) break;
          const say = decisions[c.id];
          if (verdict(c.name, c.input) === "ask" && say !== "yes") {
            if (say !== "no") { waiting.push(c.id); continue; }
            states[c.id] = { ok: false, denied: true, text: "The user declined this. Do not try it again another way; ask or continue without it." };
          } else {
            if (say === "yes") await audit(me.id, "approve", { tool: c.name, target: String(c.input.command ?? c.input.path ?? "").slice(0, 300) }, conv.project_id);
            const r = await execute(w!, c.name, c.input, { signal, onOut: (v) => emit({ t: "out", id: c.id, v }) });
            states[c.id] = { ok: !r.error, text: r.text, change: slim(r.change) };
          }
          last.meta = { ...last.meta, tools: { ...states } }; await setMeta(last);
          emit({ t: "result", id: c.id, state: { ...states[c.id], text: states[c.id].text?.slice(0, 8000) } });
        }
        if (signal.aborted) return emit({ t: "done", why: "stopped" });
        if (waiting.length) { last.meta = { ...last.meta, tools: states, pending: waiting }; await setMeta(last); emit({ t: "approve", ids: waiting }); return emit({ t: "done", why: "approve" }); }
        if (last.meta.pending) { last.meta = { ...last.meta, pending: undefined }; await setMeta(last); }
        rows.push(await add("user", calls.map((c): Block => ({ type: "tool_result", tool_use_id: c.id, content: states[c.id]?.text || "(no output)", ...(states[c.id]?.ok === false ? { is_error: true } : {}) })), { results: true }));
      } else if (last?.role === "assistant" && step === 0 && last.meta.stop !== "pause_turn") return emit({ t: "done", why: "end" });
      if (step >= STEP_MAX) return emit({ t: "done", why: "limit" });
      if (Date.now() - t0 > TIME_MAX) return emit({ t: "done", why: "continue" });
      if (step) await checkAllowance(me);

      const turns = normalize(await Promise.all(rows.map(async (r) => ({ role: r.role, content: await Promise.all(r.content.map(load)), model: r.meta.model }))), model.id);
      const room = (model.maxInput ?? 200_000) - Math.min(conv.params.maxTokens ?? 16_000, model.maxOutput ?? 16_000) - 8_000;
      const { turns: sent, dropped } = fit(turns, room);
      if (dropped && !step) emit({ t: "trim", n: dropped });
      const res = await providerOf(model).stream({ model, system, turns: sent, params: conv.params, tools, signal, onEvent: (e) => emit(e.type === "text" ? { t: "text", v: e.text } : e.type === "thinking" ? { t: "thinking", v: e.text } : { t: "tool", id: e.id, name: e.name }) });
      await track(me, res.model, res.usage, id, conv.project_id);
      if (res.content.length) { const m = await add("assistant", res.content, { model: model.id, stop: res.stop }); rows.push(m); emit({ t: "message", message: m }); }
      if (res.stop === "tool_use" || res.stop === "pause_turn") continue;
      return emit({ t: "done", why: res.stop === "stopped" ? "stopped" : res.stop === "refusal" ? "refusal" : res.stop === "max_tokens" || res.stop === "model_context_window_exceeded" ? "limit" : "end" });
    }
  } finally { await adminDb().from("nx_conversations").update({ busy_until: null }).eq("id", id); }
}
/** Newline-delimited JSON over one response. */
export function ndjson<T>(req: Request, fn: (emit: (e: T) => void, signal: AbortSignal) => Promise<void>, onError: (code: string, detail?: string) => T) {
  const enc = new TextEncoder(), stop = new AbortController();
  req.signal.addEventListener("abort", () => stop.abort());
  return new Response(new ReadableStream({
    async start(c) {
      const emit = (e: T) => { try { c.enqueue(enc.encode(`${JSON.stringify(e)}\n`)); } catch { stop.abort(); } };
      const beat = setInterval(() => { try { c.enqueue(enc.encode("\n")); } catch { stop.abort(); } }, 15_000);
      try { await fn(emit, stop.signal); } catch (e) { const { status, body } = errorBody(e); if (status === 500) console.error("[nexus] stream", e instanceof Error ? e.message : e); emit(onError(body.error, body.detail)); }
      clearInterval(beat); try { c.close(); } catch { /* client left */ }
    }, cancel() { stop.abort(); },
  }), { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" } });
}
