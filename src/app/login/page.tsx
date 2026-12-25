import { redirect } from "next/navigation";
import Login from "@/components/Login";
import Gate from "@/components/Gate";
import { getMe } from "@/lib/db";
import { missing } from "@/lib/env";
export const dynamic = "force-dynamic";
export default async function Page({ searchParams }: { searchParams: Promise<{ reset?: string; error?: string }> }) {
  const q = await searchParams, need = missing(); if (need.length) return <Gate state="setup" need={need} />;
  const me = await getMe().catch(() => null); if (me && !q.reset) redirect("/");
  return <Login reset={!!q.reset && !!me} linkError={!!q.error} />;
}
