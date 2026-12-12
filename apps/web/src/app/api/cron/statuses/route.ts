import { getDb } from "@/db/client";
import { brands } from "@/lib/brands";
import { refreshCompanies } from "@/server/companies";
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
  await refreshCompanies(true);
  for (const brand of brands()) {
    try {
      const results = await new DbSyncService(getDb(brand.id), undefined, brand.id).refreshStatuses();
      out.push(...results.map((r) => ({ brand: brand.id, ...r })));
    } catch (err) {
      // One brand's problem (a company still being set up) never stops the others.
      out.push({ brand: brand.id, error: (err instanceof Error ? err.message : String(err)).slice(0, 300) });
    }
  }
  return Response.json({ statuses: out });
}
