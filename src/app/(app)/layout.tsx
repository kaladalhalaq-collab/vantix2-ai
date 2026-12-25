import { redirect } from "next/navigation";
import Shell from "@/components/Shell";
import Gate from "@/components/Gate";
import { getMe } from "@/lib/db";
import { missing } from "@/lib/env";
import { HttpError } from "@/lib/http";
export const dynamic = "force-dynamic";
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const need = missing(); if (need.length) return <Gate state="setup" need={need} />;
  let me; try { me = await getMe(); } catch (e) { if (e instanceof HttpError) return <Gate state="schema" />; throw e; }
  if (!me) redirect("/login");
  if (me.status !== "active") return <Gate state={me.status === "blocked" ? "blocked" : "pending"} email={me.email} />;
  return <Shell admin={me.role !== "member"}>{children}</Shell>;
}
