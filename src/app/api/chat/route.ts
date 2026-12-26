import { requireMe } from "@/lib/db";
import { ndjson, work, type Ask, type ClientEvent } from "@/lib/engine";
import { originOf } from "@/lib/mcp";
import { json, route } from "@/lib/http";
export const maxDuration = 300;
/** The work belongs to the server: closing the page only stops the live view of it. /api/chat/stop ends it. */
export const POST = route(async (req) => {
  const me = await requireMe(["chat", 30, 60]), body = await json(req) as Ask, origin = originOf(req);
  return ndjson<ClientEvent>(req, (emit) => work(me, body, emit, origin), (code, detail) => ({ t: "error", code, detail }), true);
});
