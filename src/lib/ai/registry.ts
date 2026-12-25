import "server-only";
import { sysSettings } from "../db";
import { HttpError } from "../http";
import { anthropic } from "./anthropic";
import type { ModelInfo, Provider } from "./types";

const providers: Provider[] = [anthropic];
export const providerOf = (m: ModelInfo) => providers.find((p) => p.id === m.provider)!;

/** Models from every connected provider, minus the ones an admin switched off. */
export async function listModels(all = false): Promise<ModelInfo[]> {
  const ready = providers.filter((p) => p.ready());
  if (!ready.length) throw new HttpError(503, "nokey");
  const list = (await Promise.all(ready.map((p) => p.models()))).flat();
  const allow = (await sysSettings()).models;
  return all || !allow?.length ? list : list.filter((m) => allow.includes(m.id));
}
/** The model that will really be called. An id that no longer exists is an error, never a silent swap. */
export async function resolveModel(id: string): Promise<ModelInfo> {
  const list = await listModels();
  const m = list.find((x) => x.id === id);
  if (!m) throw new HttpError(400, "ai_model", id);
  return m;
}
export async function defaultModel(pref?: unknown): Promise<string> {
  const list = await listModels(), sys = (await sysSettings()).defaultModel;
  const pick = [pref, sys].find((x) => typeof x === "string" && list.some((m) => m.id === x)) as string | undefined;
  return pick ?? list.find((m) => m.line === "sonnet" && m.lifecycle === "active")?.id ?? list[0]?.id ?? "";
}
