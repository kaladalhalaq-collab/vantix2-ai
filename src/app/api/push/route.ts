import { requireMe } from "@/lib/db";
import { HttpError, json, route, str } from "@/lib/http";
import { originOf } from "@/lib/mcp";
import { notify, publicKey, subscribe, unsubscribe } from "@/lib/push";
export const GET = route(async () => { await requireMe(); return { key: await publicKey() }; });
export const POST = route(async (req) => {
  const me = await requireMe(["push", 20, 300]), b = await json(req);
  if (b.test === true) return void (await notify(me.id, { title: ["الإشعارات شغّالة", "Notifications are on"], body: ["بيوصلك إشعار لما يخلص الشغل.", "You'll get one like this when the work is done."], url: "/", tag: "test" }, originOf(req)));
  if (!b.subscription) throw new HttpError(400, "push_bad"); await subscribe(me.id, b.subscription, str(b.lang, 2));
});
export const DELETE = route(async (req) => { const me = await requireMe(); await unsubscribe(me.id, str((await json(req)).endpoint, 1000)); });
