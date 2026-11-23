import { trailingRange } from "@tuego/core";
import { getDb } from "@/db/client";
import { env } from "@/lib/env";
import { pruneRateLimits } from "@/server/rate-limit";
import { DbSyncService } from "@/server/sync-service";

// Vercel Cron calls this daily (vercel.json) with "Authorization: Bearer $CRON_SECRET".
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(req: Request) {
  const secret = env.cronSecret();
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const db = getDb();
  const jobs = await new DbSyncService(db).syncAll(trailingRange(env.syncLookbackDays()), "cron", "vercel-cron");
  await pruneRateLimits(db);
  return Response.json({ jobs: jobs.map((j) => ({ id: j.id, status: j.status, error: j.error, result: j.result })) });
}
