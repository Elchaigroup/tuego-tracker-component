import { parseArgs } from "node:util";
import { PLATFORMS, trailingRange, type Platform } from "@tuego/core";
import { getDb } from "../src/db/client";
import { syncAnalytics } from "../src/server/analytics";
import { DbSyncService } from "../src/server/sync-service";

// Sync now, optionally over a longer window (backfill). Same work as the daily cron.
//   pnpm --filter @tuego/web sync                      last SYNC_LOOKBACK_DAYS days, all sources
//   pnpm --filter @tuego/web sync --days 120           backfill 120 days
//   pnpm --filter @tuego/web sync --days 120 --platform linkedin
const { values } = parseArgs({ options: { days: { type: "string" }, platform: { type: "string" } } });
const days = Number(values.days ?? process.env.SYNC_LOOKBACK_DAYS ?? 7);
const range = trailingRange(days);
const db = getDb();
const service = new DbSyncService(db);
const only = values.platform as Platform | "ga4" | undefined;

const jobs = [];
for (const p of PLATFORMS) if (!only || only === p) jobs.push(await service.syncPlatform({ platform: p, range }, "manual", "cli"));
if (!only || only === "ga4") jobs.push(await syncAnalytics(db, range, "manual", "cli"));
for (const j of jobs) {
  const p = (j.params as { platform?: string; source?: string }).platform ?? (j.params as { source?: string }).source;
  console.log(`${p}: ${j.status}${j.error ? ` (${j.error.slice(0, 160)})` : ""}${j.result ? ` ${JSON.stringify(j.result)}` : ""}`);
}
console.log(`Range ${range.from} to ${range.to}`);
process.exit(0);
