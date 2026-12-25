import test from "node:test";
import assert from "node:assert/strict";
import { costOf, nextCost, rateOf } from "../src/lib/ai/pricing.ts";
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
test("matches the worked example on Anthropic's pricing page", () => {
  near(costOf("claude-opus-5-6", { input: 50_000, output: 15_000, cacheRead: 0, cacheWrite: 0 }).usd, 0.5);
  near(costOf("claude-opus-5-6", { input: 10_000, output: 15_000, cacheRead: 40_000, cacheWrite: 0 }).usd, 0.348);
});
test("dated ids match; a newer version never borrows an older price", () => {
  assert.equal(rateOf("claude-haiku-4-5-20251001")?.in, 1); assert.equal(rateOf("claude-opus-5-9"), null);
  const x = costOf("claude-opus-5-9", { input: 1e6, output: 0, cacheRead: 0, cacheWrite: 0 }); assert.equal(x.known, false); near(x.usd, 10);
});
test("Haiku 5.5 costs more over 100k", () => { assert.equal(rateOf("claude-haiku-5-5", 100_000)?.in, 0.1); assert.equal(rateOf("claude-haiku-5-5", 100_001)?.in, 0.5); near(costOf("claude-haiku-5-5", { input: 1, output: 0, cacheRead: 100_000, cacheWrite: 0 }).usd, (0.5 + 100_000 * 0.05) / 1e6); });
test("next step: cached history plus new text", () => near(nextCost("claude-sonnet-5-6", 100_000, 10_000), (100_000 * 0.1 + 10_000 * 2.5 + 300 * 10) / 1e6));
