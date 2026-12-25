/** An error the client may see: `code` is translated in the interface, `detail` is shown as is. */
export class HttpError extends Error { status: number; code: string; detail?: string; constructor(status: number, code: string, detail?: string) { super(detail ?? code); this.status = status; this.code = code; this.detail = detail; } }
export const errorBody = (e: unknown) => (e instanceof HttpError ? { status: e.status, body: { error: e.code, detail: e.detail } } : { status: 500, body: { error: "server", detail: undefined } });
type Ctx<P> = { params: Promise<P> };
/** Wraps a route: same-origin check for writes, JSON errors, nothing internal leaks. */
export function route<P = Record<string, string>>(fn: (req: Request, p: P) => Promise<unknown>) {
  return async (req: Request, ctx: Ctx<P>) => {
    try {
      if (req.method !== "GET") { const o = req.headers.get("origin"); if (o && new URL(o).host !== (req.headers.get("x-forwarded-host") ?? req.headers.get("host"))) throw new HttpError(403, "origin"); }
      const r = await fn(req, await ctx.params);
      return r instanceof Response ? r : Response.json(r ?? { ok: true }, { headers: { "Cache-Control": "no-store" } });
    } catch (e) {
      const { status, body } = errorBody(e);
      if (status === 500) console.error("[nexus]", req.method, new URL(req.url).pathname, e instanceof Error ? e.message : e);
      return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
    }
  };
}
export async function json(req: Request): Promise<Record<string, unknown>> { try { const v = await req.json(); return v && typeof v === "object" ? v : {}; } catch { throw new HttpError(400, "json"); } }
export const uuid = (v: unknown) => { if (typeof v !== "string" || !/^[0-9a-f-]{36}$/i.test(v)) throw new HttpError(400, "id"); return v; };
export const str = (v: unknown, max: number, fallback = "") => (typeof v === "string" ? v.slice(0, max) : fallback);
