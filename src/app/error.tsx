"use client";
import { ApiError } from "@/components/api";
import { Problem } from "@/components/ui";
export default function Err({ reset }: { reset(): void }) { return <div className="mx-auto max-w-md px-4 pt-24"><Problem error={new ApiError("server")} retry={reset} /></div>; }
