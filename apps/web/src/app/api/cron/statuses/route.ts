import { getDb } from "@/db/client";
import { BRANDS } from "@/lib/brands";
import { env } from "@/lib/env";
import { DbSyncService } from "@/server/sync-service";

// Called every 5 minutes (deploy/cron-status.sh) with "Authorization: Bearer $CRON_SECRET": refreshes campaign and ad
// statuses for every brand, so a campaign paused or ended on a platform leaves "Active" within minutes. The full sync
// (spend, results) stays on /api/cron/sync every 30 minutes.
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function GET(req: Request) {
  const secret = env.cronSecret();
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const out = [];
  for (const brand of BRANDS) {
    const results = await new DbSyncService(getDb(brand.id), undefined, brand.id).refreshStatuses();
    out.push(...results.map((r) => ({ brand: brand.id, ...r })));
  }
  return Response.json({ statuses: out });
}
