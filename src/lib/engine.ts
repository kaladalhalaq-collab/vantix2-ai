import "server-only";
import { after } from "next/server";
import { adminDb, audit, sysSettings, userDb, type Me } from "./db";
import { HttpError, errorBody, uuid } from "./http";
import { estimate, fit, normalize } from "./ai/context";
import { costOf, DEFAULT_CAP, nextCost, ownCost } from "./ai/pricing";
import { isOwn, providerOf, resolveModel } from "./ai/registry";
import { checkAllowance, track } from "./ai/usage";
import type { Block, Params } from "./ai/types";
import { execute, slim, systemPrompt, toolUses, TOOLS, verdict } from "./agent";
import { CONNECTOR_TOOLS, openConnectors } from "./mcp";
import { canRun } from "./sandbox";
import { sealTicket } from "./job";
import { notify } from "./push";
import { isFree } from "./policy";
import { openWorkspace, touch, type Workspace } from "./workspace";

export type Conversation = { id: string; user_id: string; project_id: string | null; kind: "chat" | "agent"; title: string; model: string; params: Params; pinned: boolean; archived: boolean; created_at: string; updated_at: string };
export type ToolState = { ok?: boolean; text?: string; change?: ReturnType<typeof slim>; denied?: boolean };
export type Message = { id: string; seq: number; role: "user" | "assistant"; content: Block[]; meta: { model?: string; stop?: string; tools?: Record<string, ToolState>; pending?: string[]; results?: boolean; dropped?: number; cost?: number; priced?: boolean; ctx?: number; grants?: number; always?: string[] }; created_at: string };
export type ClientEvent =
  | { t: "user"; message: Message } | { t: "text"; v: string } | { t: "thinking"; v: string } | { t: "message"; message: Message } | { t: "tool"; id: string; name: string } | { t: "out"; id: string; v: string }
  | { t: "result"; id: string; state: ToolState } | { t: "approve"; ids: string[]; always?: string[] } | { t: "title"; v: string } | { t: "trim"; n: number } | { t: "cost"; spent: number; limit: number; next: number } | { t: "error"; code: string; detail?: string } | { t: "done"; why: "end" | "approve" | "continue" | "background" | "stopped" | "limit" | "refusal" | "cost" };
export type Ask = { conversationId: unknown; action: unknown; text?: unknown; files?: unknown; messageId?: unknown; decisions?: unknown; more?: unknown; go?: unknown };

const COLS = "id,seq,role,content,meta,created_at", STEP_MAX = 60, STEP_FREE = 250;
/** One invocation lives 300 s. A new step starts only while there is time left to finish it; otherwise a fresh invocation takes over. */
const TIME = { step: Number(process.env.NX_STEP_MS) || 130_000, hard: 285_000 };
export type Outcome = { why: Extract<ClientEvent, { t: "done" }>["why"]; steps: number; conv: Conversation; said: string };
const isLink = (n: string) => n === "use_connector" || n === "connector_tools";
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
const CHAT_SYSTEM = `You are the assistant inside VANTIX AI, an app for chatting and building software. Answer in the language the user writes in (Arabic dialects included). Lead with the answer, keep it as short as the question allows, and use Markdown; put code in fenced blocks with the language named. Say when you are not sure. In this chat you cannot open repositories, run code or browse the web; for work on real project files, point the user to Developer Studio.`;

/** Runs one request to the end, emitting events as they happen. Everything the user sees is also saved, so it goes on just the same when nobody is listening. `chain` continues work a previous invocation started and still holds the lock for. */
export async function converse(me: Me, ask: Ask, emit: (e: ClientEvent) => void, origin: string, chain?: { steps: number }): Promise<Outcome> {
  const db = await userDb(), id = uuid(ask.conversationId), t0 = Date.now();
  const { data: conv } = await db.from("nx_conversations").select("*").eq("id", id).maybeSingle() as { data: Conversation | null };
  if (!conv || conv.user_id !== me.id) throw new HttpError(404, "conversation");
  const model = await resolveModel(me.id, conv.model), own = isOwn(model.id), free = isFree(me), provider = await providerOf(me.id, model);
  if (!own) await checkAllowance(me);
  const row = () => adminDb().from("nx_conversations"), busy = async () => (await row().select("busy_until").eq("id", id).maybeSingle()).data?.busy_until as string | null | undefined;
  if (chain) {
    // stopped between two invocations: only the few seconds Stop leaves, or nothing, remain on the lock
    const v = await busy(); if (!v || Date.parse(v) - Date.now() < 9000) { await row().update({ busy_until: null }).eq("id", id); emit({ t: "done", why: "stopped" }); return { why: "stopped", steps: chain.steps, conv, said: "" }; }
    await row().update({ busy_until: new Date(Date.now() + 300_000).toISOString() }).eq("id", id);
  }
  else { const lock = await adminDb().rpc("nx_lock", { p_user: me.id, p_conv: id, p_seconds: 300 }); if (lock.error) throw new HttpError(500, "schema"); if (!lock.data) throw new HttpError(409, "busy"); }
  // Stop is a change of the lock's time: it reaches this work wherever it runs, with or without an open page
  const mine = await busy(), stop = new AbortController(), signal = stop.signal; let held = mine, late = false, keep = false, steps = chain?.steps ?? 0;
  const watch = setInterval(() => { void busy().then((v) => { if (v !== undefined && v !== mine) { held = v; stop.abort(); } }, () => {}); }, 2000), hard = setTimeout(() => { late = true; stop.abort(); }, TIME.hard);
  const finish = (why: Outcome["why"]): Outcome => { const a = rows.findLast((r) => r.role === "assistant"); emit({ t: "done", why }); return { why, steps, conv, said: a && a.seq > (from?.seq ?? 0) ? a.content.filter((b) => b.type === "text").map((b) => String(b.text)).join(" ") : "" }; };
  const over = (): Outcome => { keep = true; return { why: "continue", steps, conv, said: "" }; };
  let rows: Message[] = [], from: Message | undefined;
  const links = await openConnectors(me, origin);
  try {
    const list = async () => { const { data, error } = await db.from("nx_messages").select(COLS).eq("conversation_id", id).order("seq"); if (error) throw new HttpError(500, "schema"); return data as Message[]; };
    const add = async (role: Message["role"], content: Block[], meta: Message["meta"] = {}) => { const { data, error } = await db.from("nx_messages").insert({ conversation_id: id, user_id: me.id, role, content, meta }).select(COLS).single(); if (error) throw new HttpError(400, "save", error.message); return data as Message; };
    const setMeta = async (m: Message) => { await db.from("nx_messages").update({ meta: m.meta }).eq("id", m.id); };
    rows = await list();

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
    else if (ask.go === true) { const l = rows[rows.length - 1]; if (l?.role === "assistant" && ["max_tokens", "stopped"].includes(String(l.meta.stop))) rows.push(await add("user", [{ type: "text", text: "Continue exactly where you stopped." }], { results: true })); }
    await db.from("nx_conversations").update({ updated_at: new Date().toISOString() }).eq("id", id);

    let w: Workspace | null = null, runs = false;
    if (conv.kind === "agent") { if (!conv.project_id) throw new HttpError(404, "project"); w = await openWorkspace(me, conv.project_id); await touch(conv.project_id); try { canRun(me); runs = true; } catch { /* the agent is told */ } }
    const mineTools = w ? (runs ? TOOLS : TOOLS.filter((t) => t.name !== "run_command")) : [], used = rows.some((r) => r.content.some((b) => b.type === "tool_use" && isLink(String(b.name))));
    const all = [...mineTools, ...(links.any || used ? CONNECTOR_TOOLS : [])], tools = all.length ? all : undefined;
    const judge = (n: string, i: Record<string, unknown>) => (n === "use_connector" ? links.verdict(i) : free ? "auto" : verdict(n, i));
    const custom = typeof conv.params.system === "string" ? conv.params.system.slice(0, 4000) : "";
    const system = `${w ? systemPrompt(w, runs, free) : CHAT_SYSTEM}${links.prompt()}${custom ? `\n\nThe user's own instructions for this conversation:\n${custom}` : ""}`;
    const decisions = (ask.decisions && typeof ask.decisions === "object" ? ask.decisions : {}) as Record<string, unknown>;

    // ── what this request has cost so far, and how far it may go without asking
    const cap = (await sysSettings()).cap ?? DEFAULT_CAP, start = () => rows.findLastIndex((r) => r.role === "user" && !r.meta.results); from = rows[start()];
    if (action === "resume" && ask.more === true && from) { from.meta = { ...from.meta, grants: (from.meta.grants ?? 0) + 1 }; await setMeta(from); }

    // ── model → tools → model, until it is done, needs the user, or this request's time is up
    for (let step = 0; ; step++) {
      const last = rows[rows.length - 1];
      const calls = last?.role === "assistant" && tools ? toolUses(last.content) : [];
      if (calls.length && last.meta.stop === "tool_use") {
        const states = { ...(last.meta.tools ?? {}) }, waiting: string[] = [];
        for (const c of calls) {
          if (states[c.id]) continue;
          if (signal.aborted) break;
          const say = decisions[c.id];
          if (!say && c.name === "run_command" && Date.now() - t0 > TIME.step - 40_000) return over(); // a build needs a fresh invocation, not what is left of this one
          if (judge(c.name, c.input) === "ask" && say !== "yes" && say !== "always") {
            if (say !== "no") { waiting.push(c.id); continue; }
            states[c.id] = { ok: false, denied: true, text: "The user declined this. Do not try it again another way; ask or continue without it." };
          } else {
            if (say === "yes" || say === "always") await audit(me.id, "approve", { tool: c.name, target: String(c.input.command ?? c.input.path ?? (c.input.connector ? `${c.input.connector}: ${c.input.tool}` : "")).slice(0, 300) }, conv.project_id);
            if (say === "always" && c.name === "use_connector") await links.allow(c.input);
            const r = isLink(c.name) ? await links.run(c.name, c.input, signal) : !w ? { text: "Not available here.", error: true, change: undefined } : await execute(w, c.name, c.input, { signal, onOut: (v) => emit({ t: "out", id: c.id, v }) });
            states[c.id] = { ok: !r.error, text: r.text, change: slim(r.change) };
          }
          last.meta = { ...last.meta, tools: { ...states } }; await setMeta(last);
          emit({ t: "result", id: c.id, state: { ...states[c.id], text: states[c.id].text?.slice(0, 8000) } });
        }
        if (signal.aborted) return finish(late ? "limit" : "stopped");
        if (waiting.length) { last.meta = { ...last.meta, tools: states, pending: waiting, always: calls.filter((c) => c.name === "use_connector" && links.mayAlways(c.input)).map((c) => c.id) }; await setMeta(last); emit({ t: "approve", ids: waiting, always: last.meta.always }); return finish("approve"); }
        if (last.meta.pending) { last.meta = { ...last.meta, pending: undefined }; await setMeta(last); }
        rows.push(await add("user", calls.map((c): Block => ({ type: "tool_result", tool_use_id: c.id, content: states[c.id]?.text || "(no output)", ...(states[c.id]?.ok === false ? { is_error: true } : {}) })), { results: true }));
      } else if (last?.role === "assistant" && step === 0 && last.meta.stop !== "pause_turn") return finish("end");
      if (steps >= (free ? STEP_FREE : STEP_MAX)) return finish("limit");
      if (step && Date.now() - t0 > TIME.step) return over();
      if (step && !own) await checkAllowance(me);
      steps++;

      const turns = normalize(await Promise.all(rows.map(async (r) => ({ role: r.role, content: await Promise.all(r.content.map(load)), model: r.meta.model }))), model.id);
      const room = (model.maxInput ?? (own ? 120_000 : 200_000)) - Math.min(conv.params.maxTokens ?? 16_000, model.maxOutput ?? 16_000) - 8_000;
      const { turns: sent, dropped } = fit(turns, room);
      if (dropped && !step) emit({ t: "trim", n: dropped });
      if (cap > 0) {
        const spent = rows.slice(start()).reduce((n, r) => n + (r.meta.cost ?? 0), 0), limit = () => cap * (1 + (from?.meta.grants ?? 0));
        const prev = rows.findLast((r) => r.role === "assistant"), warm = !!prev?.meta.ctx && prev.meta.model === model.id && Date.now() - Date.parse(prev.created_at) < 290_000;
        const fresh = warm ? estimate(turns[turns.length - 1].content) : sent.reduce((n, x) => n + estimate(x.content), 0) + Math.ceil(system.length / 3);
        const before = warm ? prev!.meta.ctx! : 0, next = own ? ownCost(model.price, { input: before + fresh, output: 300, cacheRead: 0, cacheWrite: 0 }).usd : nextCost(model.id, before, fresh);
        // the user was shown this step's price and said go on: allow all of it, not only one more limit
        if (!step && ask.more === true && from && spent + next > limit()) { from.meta = { ...from.meta, grants: Math.ceil((spent + next) / cap) }; await setMeta(from); }
        if (spent + next > limit()) { emit({ t: "cost", spent, limit: limit(), next }); return finish("cost"); }
      }
      const res = await provider.stream({ model, system, turns: sent, params: conv.params, tools, signal, onEvent: (e) => emit(e.type === "text" ? { t: "text", v: e.text } : e.type === "thinking" ? { t: "thinking", v: e.text } : { t: "tool", id: e.id, name: e.name }) });
      await track(me, own ? model.id : res.model, res.usage, id, conv.project_id);
      const paid = own ? ownCost(model.price, res.usage) : costOf(res.model, res.usage), ctx = res.usage.input + res.usage.cacheRead + res.usage.cacheWrite + res.usage.output;
      if (res.content.length) { const m = await add("assistant", res.content, { model: model.id, stop: res.stop, cost: paid.usd, priced: paid.known, ctx }); rows.push(m); emit({ t: "message", message: m }); }
      if (res.stop === "tool_use" || res.stop === "pause_turn") continue;
      return finish(res.stop === "stopped" ? (late ? "limit" : "stopped") : res.stop === "refusal" ? "refusal" : res.stop === "max_tokens" || res.stop === "model_context_window_exceeded" ? "limit" : "end");
    }
  } finally { clearInterval(watch); clearTimeout(hard); links.close(); if (!keep) await (held ? row().update({ busy_until: null }).eq("id", id).eq("busy_until", held) : row().update({ busy_until: null }).eq("id", id)); }
}
/** Asks the work on this conversation to stop, wherever it runs. The lock is left for the few seconds it needs to save what it has. */
export async function stopWork(me: Me, id: string) { await adminDb().from("nx_conversations").update({ busy_until: new Date(Date.now() + 8000).toISOString() }).eq("id", id).eq("user_id", me.id).gt("busy_until", new Date().toISOString()); }

/** Tells the member's devices how it ended. Nothing to say when they stopped it themselves. */
async function tell(me: Me, o: { conv: Pick<Conversation, "id" | "kind" | "project_id" | "title">; why: Outcome["why"] | "error"; said?: string; code?: string }, origin: string) {
  if (o.why === "stopped" || o.why === "background") return;
  const T: Partial<Record<typeof o.why, [string, string]>> = { end: ["خلص الشغل", "Your work is done"], approve: ["بحاجة موافقتك عشان يكمل", "Waiting for your approval"], cost: ["وصل سقف التكلفة، بدك يكمل؟", "Reached the cost limit. Continue?"], limit: ["وقف عند الحد، افتح وكمّله", "Paused at the limit. Open to continue"], continue: ["وقف مؤقتاً، افتح وكمّله", "Paused. Open to continue"], refusal: ["النموذج ما قبل الطلب", "The model declined the request"], error: ["وقف الشغل بسبب خطأ", "The work stopped on an error"] };
  const said = (o.said ?? "").replace(/```[\s\S]*?```/g, " ").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[#*_`>|]+/g, "").replace(/\s+/g, " ").trim(), title = o.conv.title || "VANTIX AI";
  await notify(me.id, { title: T[o.why] ?? T.end!, body: o.why === "end" && said ? said : title, url: o.conv.kind === "agent" && o.conv.project_id ? `/studio/${o.conv.project_id}` : `/chat/${o.conv.id}`, tag: `c:${o.conv.id}` }, origin);
}
/** Hands the work to a fresh invocation of this same server. False when it could not be reached. */
async function handOver(me: Me, o: Outcome, origin: string) {
  const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  try { const r = await fetch(`${origin}/api/chat/continue`, { method: "POST", redirect: "error", headers: { "Content-Type": "application/json", ...(bypass ? { "x-vercel-protection-bypass": bypass } : {}) }, body: JSON.stringify({ ticket: sealTicket({ u: me.id, c: o.conv.id, n: o.steps, exp: Date.now() + 60_000 }) }), signal: AbortSignal.timeout(15_000) }); return r.status === 202; } catch { return false; }
}
/** One request from start to finish, over as many invocations as it needs, with a notification at the end. */
export async function work(me: Me, ask: Ask, emit: (e: ClientEvent) => void, origin: string, chain?: { steps: number }) {
  const id = String(ask.conversationId);
  try {
    const o = await converse(me, ask, emit, origin, chain);
    if (o.why === "continue") {
      if (await handOver(me, o, origin)) return emit({ t: "done", why: "background" });
      await adminDb().from("nx_conversations").update({ busy_until: null }).eq("id", id); emit({ t: "done", why: "continue" }); // an open page goes on by itself
    }
    await tell(me, o, origin);
  } catch (e) {
    const { status, body } = errorBody(e); if (status === 500) console.error("[app] chat", e instanceof Error ? e.message : e);
    emit({ t: "error", code: body.error, detail: body.detail });
    if (chain) await adminDb().from("nx_conversations").update({ busy_until: null }).eq("id", id);
    if (["aborted", "busy", "empty", "no_images", "no_pdf", "conversation", "message", "action"].includes(body.error)) return;
    await audit(me.id, "error", { where: "chat", code: body.error, detail: body.detail });
    const { data } = await adminDb().from("nx_conversations").select("id,kind,project_id,title").eq("id", id).eq("user_id", me.id).maybeSingle();
    if (data) await tell(me, { conv: data as Conversation, why: "error", code: body.error }, origin);
  }
}
/** Newline-delimited JSON over one response. `keep`: the work goes on when the page goes away; otherwise that stops it. */
export function ndjson<T>(req: Request, fn: (emit: (e: T) => void, signal: AbortSignal) => Promise<void>, onError: (code: string, detail?: string) => T, keep = false) {
  const enc = new TextEncoder(), stop = new AbortController(); let c: ReadableStreamDefaultController<Uint8Array> | null = null;
  const gone = () => { c = null; if (!keep) stop.abort(); }, put = (s: string) => { try { c?.enqueue(enc.encode(s)); } catch { gone(); } };
  req.signal.addEventListener("abort", gone);
  const body = new ReadableStream<Uint8Array>({ start(x) { c = x; }, cancel: gone }), emit = (e: T) => put(`${JSON.stringify(e)}\n`), beat = setInterval(() => put("\n"), 15_000);
  const run = fn(emit, stop.signal).catch((e) => { const { status, body: b } = errorBody(e); if (status === 500) console.error("[app] stream", e instanceof Error ? e.message : e); emit(onError(b.error, b.detail)); }).finally(() => { clearInterval(beat); try { c?.close(); } catch { /* client left */ } });
  after(run); // the platform keeps this invocation alive until the work itself is over
  return new Response(body, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" } });
}
