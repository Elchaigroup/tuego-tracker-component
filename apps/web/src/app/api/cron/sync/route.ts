import { trailingRange } from "@tuego/core";
import { getDb } from "@/db/client";
import { brands } from "@/lib/brands";
import { env } from "@/lib/env";
import { isHr } from "@/lib/hr";
import { syncAnalytics } from "@/server/analytics";
import { refreshCompanies } from "@/server/companies";
import { purgeOldApplicants } from "@/server/hr/applicants";
import { pruneRateLimits } from "@/server/rate-limit";
import { DbSyncService } from "@/server/sync-service";
import { salesSyncRange, syncTuegoSales, TUEGO_SALES_BRANDS } from "@/server/tuego-sales";

// Vercel Cron calls this daily (vercel.json) with "Authorization: Bearer $CRON_SECRET".
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(req: Request) {
  const secret = env.cronSecret();
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const range = trailingRange(env.syncLookbackDays());
  // Every brand, one after another: each has its own connections and its own data.
  const out = [];
  await refreshCompanies(true);
  for (const brand of brands()) {
    const db = getDb(brand.id);
    const jobs = await new DbSyncService(db, undefined, brand.id).syncAll(range, "cron", "vercel-cron");
    jobs.push(await syncAnalytics(db, range, "cron", "vercel-cron", undefined, brand.id));
    if (TUEGO_SALES_BRANDS.includes(brand.id)) jobs.push(await syncTuegoSales(db, brand.id, salesSyncRange(env.syncLookbackDays()), "cron", "vercel-cron"));
    await pruneRateLimits(db);
    out.push(...jobs.map((j) => ({ brand: brand.id, id: j.id, status: j.status, error: j.error, result: j.result })));
  }
  if (isHr()) await purgeOldApplicants(getDb());
  return Response.json({ jobs: out });
}
