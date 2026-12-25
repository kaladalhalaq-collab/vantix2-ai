import { requireMe } from "@/lib/db";
import { route } from "@/lib/http";
import { tokenOf } from "@/lib/connections";
import * as vercel from "@/lib/vercel";
export const GET = route(async () => { const me = await requireMe(); return { projects: await vercel.projects(await tokenOf(me.id, "vercel")) }; });
