import { openBucket } from "@/lib/bench";
import { requireMe } from "@/lib/db";
import { route } from "@/lib/http";
/** Called before the first video or document of a visit is uploaded: makes sure the private bucket takes it. */
export const POST = route(async () => { await requireMe(["files", 30, 60]); await openBucket(); });
