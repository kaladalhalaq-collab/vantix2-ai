import { requireMe } from "@/lib/db";
import { route } from "@/lib/http";
import { defaultModel, listModels } from "@/lib/ai/registry";
export const GET = route(async (req) => { const me = await requireMe(), all = new URL(req.url).searchParams.has("all") && me.role !== "member"; return { models: await listModels(me.id, all), selected: await defaultModel(me.id, me.prefs.model) }; });
