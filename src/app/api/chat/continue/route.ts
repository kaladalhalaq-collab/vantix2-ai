import { after } from "next/server";
import { memberById } from "@/lib/db";
import { work } from "@/lib/engine";
import { HttpError, json, route } from "@/lib/http";
import { job, openTicket } from "@/lib/job";
import { originOf } from "@/lib/mcp";
export const maxDuration = 300;
/** Called only by this server, with a ticket it sealed itself a moment ago: carries on work that outlived one invocation. */
export const POST = route(async (req) => {
  const t = openTicket((await json(req)).ticket), me = t && await memberById(t.u); if (!t || !me) throw new HttpError(403, "origin");
  const origin = originOf(req);
  after(() => job.run({ user: me.id }, () => work(me, { conversationId: t.c, action: "resume" }, () => {}, origin, { steps: t.n })));
  return new Response(null, { status: 202 });
});
