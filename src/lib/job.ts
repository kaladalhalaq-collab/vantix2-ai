import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { env } from "./env";
import { open, seal } from "./crypto";
/** Set while work goes on with no browser attached: there are no cookies, so the database is reached with the server key and every row is checked against this user. */
export const job = new AsyncLocalStorage<{ user: string }>();
/** `n`: steps already taken in this piece of work, over every invocation it needed. */
export type Ticket = { u: string; c: string; n: number; exp: number };
const BOUND = "chat:continue";
/** Lets this server, and nobody else, pick up the same piece of work in a fresh invocation. */
export const sealTicket = (t: Ticket) => seal(JSON.stringify(t), BOUND, env.secret);
export function openTicket(s: unknown): Ticket | null { try { const t = JSON.parse(open(String(s), BOUND, env.secret)) as Ticket; return t.exp > Date.now() ? t : null; } catch { return null; } }
