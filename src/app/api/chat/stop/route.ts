import { requireMe } from "@/lib/db";
import { stopWork } from "@/lib/engine";
import { json, route, uuid } from "@/lib/http";
export const POST = route(async (req) => { const me = await requireMe(), b = await json(req); await stopWork(me, uuid(b.conversationId)); });
