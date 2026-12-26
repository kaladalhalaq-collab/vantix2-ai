import "server-only";
import { sysSettings } from "../db";
import { HttpError } from "../http";
import { anthropic } from "./anthropic";
import { compat, providerRows } from "./compat";
import type { ModelInfo, Provider } from "./types";

/** The app's own providers, plus every service the member connected with their own key. */
const builtin: Provider[] = [anthropic];
/** Ids of models reached with a member's own key start with this. */
export const isOwn = (id: string) => id.startsWith("x:");
const ownOf = async (user: string): Promise<Provider[]> => (await providerRows(user).catch(() => [])).map(compat); // no table yet: the feature simply isn't there

export async function providerOf(user: string, m: ModelInfo): Promise<Provider> {
  const p = builtin.find((x) => x.id === m.provider) ?? (await ownOf(user)).find((x) => x.id === m.provider);
  if (!p) throw new HttpError(400, "ai_model", m.name); return p;
}
/** Models from every connected provider, minus the app's own that an admin switched off. A service that is down hides only itself. */
export async function listModels(user: string | null, all = false): Promise<ModelInfo[]> {
  const ready = [...builtin.filter((p) => p.ready()), ...(user ? await ownOf(user) : [])];
  if (!ready.length) throw new HttpError(503, "nokey");
  const got = await Promise.allSettled(ready.map((p) => p.models())), list = got.flatMap((g) => (g.status === "fulfilled" ? g.value : []));
  if (!list.length) throw (got.find((g) => g.status === "rejected") as PromiseRejectedResult | undefined)?.reason ?? new HttpError(503, "nokey");
  const allow = (await sysSettings()).models;
  return all || !allow?.length ? list : list.filter((m) => isOwn(m.id) || allow.includes(m.id));
}
/** The model that will really be called. An id that no longer exists is an error, never a silent swap. */
export async function resolveModel(user: string, id: string): Promise<ModelInfo> {
  if (isOwn(id)) { const p = (await ownOf(user)).find((x) => id.startsWith(`x:${x.id}:`)), m = (await p?.models())?.find((x) => x.id === id); if (!m) throw new HttpError(400, "ai_model"); return m; }
  const m = (await listModels(null)).find((x) => x.id === id);
  if (!m) throw new HttpError(400, "ai_model", id);
  return m;
}
export async function defaultModel(user: string, pref?: unknown): Promise<string> {
  const list = await listModels(user), sys = (await sysSettings()).defaultModel;
  const pick = [pref, sys].find((x) => typeof x === "string" && list.some((m) => m.id === x)) as string | undefined;
  return pick ?? list.find((m) => m.line === "sonnet" && m.lifecycle === "active")?.id ?? list[0]?.id ?? "";
}
