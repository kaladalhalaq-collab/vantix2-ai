import "server-only";
import { lookup } from "node:dns";
import { Agent, fetch as ufetch } from "undici";
import type { FetchLike } from "@modelcontextprotocol/sdk/shared/transport.js";
import { HttpError } from "./http";
import { privateAddress, publicUrl } from "./netguard";
/** For a service on your own machine while developing. Never set it on a public server. */
export const LOCAL = process.env.MCP_ALLOW_PRIVATE === "1";
export const connectorUrl = (v: unknown) => publicUrl(v, LOCAL);
/** https to public addresses only, decided on the address really connected to. */
const agentFor = (wait: number, max: number) => new Agent({ maxResponseSize: max, headersTimeout: wait, bodyTimeout: wait * 2, connect: { timeout: 10_000, lookup: (host, o, cb) => lookup(host, { ...o, all: true }, (e, list) => {
  const done = cb as (e: Error | null, a?: unknown, f?: number) => void;
  if (e) return done(e); if (!list.length || (!LOCAL && list.some((x) => privateAddress(x.address)))) return done(new Error("address not allowed"));
  return (o as { all?: boolean }).all ? done(null, list) : done(null, list[0].address, list[0].family); }) } });
const via = (agent: Agent): FetchLike => async (u, init) => { if (!connectorUrl(u)) throw new HttpError(400, "mcp_url"); return await ufetch(String(u), { ...(init as object), dispatcher: agent } as Parameters<typeof ufetch>[1]) as unknown as Response; };
export const guarded = via(agentFor(60_000, 8 * 1024 * 1024));
/** Models can think for minutes before the first word. A key must never follow a redirect to another address. */
const slow = via(agentFor(280_000, 32 * 1024 * 1024));
export const guardedAi: FetchLike = (u, init) => slow(u, { ...init, redirect: "error" });
