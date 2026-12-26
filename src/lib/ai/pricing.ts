/**
 * USD per million tokens, from https://platform.claude.com/docs/en/about-claude/pricing (read 26 Dec 2026).
 * The Models API does not return prices, so new models are added here by hand. A model that is not listed shows no
 * price, and the per-request limit counts it at the highest rate so it can never slip past.
 */
export type Rate = { in: number; write: number; read: number; out: number };
type Tokens = { input: number; output: number; cacheRead: number; cacheWrite: number };
const r = (input: number, out: number, hit = 0.1): Rate => ({ in: input, write: input * 1.25, read: input * hit, out });
const RATES: Record<string, Rate> = {
  "claude-fable-5-2": r(8, 40, 0.025), "claude-mythos-5-2": r(8, 40, 0.025), "claude-fable-5-1": r(10, 50, 0.025), "claude-mythos-5-1": r(10, 50, 0.025), "claude-fable-5": r(10, 50), "claude-mythos-5": r(10, 50),
  "claude-opus-5-6": r(4, 20, 0.05), "claude-opus-5-5": r(4, 20, 0.05), "claude-opus-5": r(5, 25), "claude-opus-4-8": r(5, 25), "claude-opus-4-7": r(5, 25), "claude-opus-4-6": r(5, 25), "claude-opus-4-5": r(5, 25),
  "claude-sonnet-5-6": r(2, 10, 0.05), "claude-sonnet-5-5": r(2, 10, 0.05), "claude-sonnet-5": r(2, 10), "claude-sonnet-4-6": r(3, 15), "claude-sonnet-4-5": r(3, 15),
  "claude-haiku-5-5": r(0.1, 0.5), "claude-haiku-4-5": r(1, 5),
};
const LONG_HAIKU = r(0.5, 2.5), HIGHEST = r(10, 50);
/** Exact id, or the id with a date after it. A newer version never borrows an older one's price. */
export const rateOf = (model: string, prompt = 0): Rate | null => { const k = model.replace(/-\d{8}$/, ""); return k === "claude-haiku-5-5" && prompt > 100_000 ? LONG_HAIKU : RATES[k] ?? null; };
const sum = (x: Rate, u: Tokens) => (u.input * x.in + u.cacheWrite * x.write + u.cacheRead * x.read + u.output * x.out) / 1e6;
export function costOf(model: string, u: Tokens): { usd: number; known: boolean } { const x = rateOf(model, u.input + u.cacheRead + u.cacheWrite); return { usd: sum(x ?? HIGHEST, u), known: !!x }; }
/** The least the next call will cost: what was sent last time is read from the cache, the rest is new. */
export const nextCost = (model: string, before: number, fresh: number) => costOf(model, { input: 0, output: 300, cacheRead: before, cacheWrite: fresh }).usd;
/** A service the member pays for directly: its published price, or no number at all when it doesn't publish one. */
export const ownCost = (p: { in: number; out: number } | null | undefined, u: Tokens): { usd: number; known: boolean } => (p ? { usd: sum({ in: p.in, write: p.in, read: p.in, out: p.out }, u), known: true } : { usd: 0, known: false });
export const DEFAULT_CAP = 0.25;
/** Web search: $10 per 1,000 (platform.claude.com, read 26 Dec 2026). Reading a page costs only its tokens. */
export const SEARCH_USD = 0.01;
