import type { Block, Turn } from "./types";
/** Rough size: about 3 characters per token on mixed Arabic, English and code (errs on the high side); media counted flat. */
export const estimate = (b: Block[]): number => b.reduce((t, x) => t + (x.type === "image" ? 1600 : x.type === "document" ? 20000 : x.type === "tool_result" && Array.isArray(x.content) ? estimate(x.content as Block[]) : x.type === "web_fetch_tool_result" ? Math.min(25_000, Math.ceil(JSON.stringify(x).length / 3)) : Math.ceil(JSON.stringify(x).length / 3)), 0);

const isResult = (t: Turn) => t.content.some((b) => b.type === "tool_result");
/**
 * Fits the history in the model's window by dropping the oldest turns. The cut always lands on a real user message,
 * so a tool call is never separated from its result.
 */
export function fit(turns: Turn[], budget: number): { turns: Turn[]; dropped: number } {
  let total = 0, from = turns.length;
  for (let i = turns.length - 1; i >= 0; i--) { total += estimate(turns[i].content); if (total > budget && from < turns.length) break; if (turns[i].role === "user" && !isResult(turns[i])) from = i; }
  if (from === turns.length) from = Math.max(0, turns.findLastIndex((t) => t.role === "user" && !isResult(t)));
  return { turns: turns.slice(from), dropped: from };
}
/** Turns ready to send: consecutive same-role turns merged, empty ones removed, every tool call answered, reasoning blocks kept only for the model that wrote them. */
export function normalize(rows: { role: "user" | "assistant"; content: Block[]; model?: string }[], model: string): Turn[] {
  const out: Turn[] = [];
  rows.forEach((r) => {
    const content = r.content.filter((b) => !(b.type === "text" && !String(b.text ?? "").trim()) && !((b.type === "thinking" || b.type === "redacted_thinking") && r.model !== model)).map((b) => { if (!b.extra || r.model === model) return b; const { extra: _x, ...rest } = b; return rest as Block; });
    if (!content.length) return;
    const last = out[out.length - 1];
    if (last?.role === "assistant") {
      const open = last.content.filter((b) => b.type === "tool_use").map((b) => String(b.id));
      if (open.length) {
        const got = r.role === "user" ? new Set(content.filter((b) => b.type === "tool_result").map((b) => String(b.tool_use_id))) : new Set<string>();
        const lost = open.filter((id) => !got.has(id)).map((id): Block => ({ type: "tool_result", tool_use_id: id, is_error: true, content: "Interrupted: the user stopped before this ran." }));
        if (r.role === "user") { const res = content.filter((b) => b.type === "tool_result"), rest = content.filter((b) => b.type !== "tool_result"); out.push({ role: "user", content: [...res, ...lost, ...rest] }); return; }
        out.push({ role: "user", content: lost });
      }
    }
    const prev = out[out.length - 1];
    if (prev?.role === r.role) prev.content = [...prev.content, ...content]; else out.push({ role: r.role, content });
  });
  while (out[0]?.role === "assistant") out.shift();
  return out;
}
