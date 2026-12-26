import { requireMe, audit } from "@/lib/db";
import { HttpError, json, route, str, uuid } from "@/lib/http";
import { addProvider, dropProvider, providerRows } from "@/lib/ai/compat";
/** Never the key: only the name and address. */
export const GET = route(async () => { const me = await requireMe(); return { providers: (await providerRows(me.id)).map(({ id, name, url }) => ({ id, name, url })) }; });
export const POST = route(async (req) => {
  const me = await requireMe(["provider", 10, 300]), b = await json(req), name = str(b.name, 40).trim(), token = str(b.token, 500).trim();
  if (!name) throw new HttpError(400, "name"); if (token.length < 8 || /\s/.test(token)) throw new HttpError(400, "token");
  const r = await addProvider(me.id, name, str(b.url, 300), token); await audit(me.id, "provider.add", { name }); return r;
});
export const DELETE = route(async (req) => { const me = await requireMe(); await dropProvider(me.id, uuid(new URL(req.url).searchParams.get("id"))); });
