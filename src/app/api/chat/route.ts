import { requireMe, audit } from "@/lib/db";
import { converse, ndjson, type Ask, type ClientEvent } from "@/lib/engine";
import { originOf } from "@/lib/mcp";
import { json, route } from "@/lib/http";
export const maxDuration = 300;
export const POST = route(async (req) => {
  const me = await requireMe(["chat", 30, 60]), body = await json(req) as Ask;
  return ndjson<ClientEvent>(req, (emit, signal) => converse(me, body, signal, emit, originOf(req)), (code, detail) => { if (!["aborted", "busy"].includes(code)) void audit(me.id, "error", { where: "chat", code, detail }); return { t: "error", code, detail }; });
});
