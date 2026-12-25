import { redirect } from "next/navigation";
import type { EmailOtpType } from "@supabase/supabase-js";
import { userDb } from "@/lib/db";
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams, db = await userDb(), type = q.get("type") as EmailOtpType | null;
  const { error } = q.get("code") ? await db.auth.exchangeCodeForSession(q.get("code")!) : q.get("token_hash") && type ? await db.auth.verifyOtp({ token_hash: q.get("token_hash")!, type }) : { error: true };
  redirect(error ? "/login?error=link" : q.get("next") === "reset" || type === "recovery" ? "/login?reset=1" : "/");
}
