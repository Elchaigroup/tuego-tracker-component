import { parseArgs } from "node:util";
import { PLATFORMS, type Platform } from "@tuego/core";
import { getDb } from "../src/db/client";
import { DEFAULT_BRAND, isBrandId } from "../src/lib/brands";
import { syncAnalytics } from "../src/server/analytics";
import { syncRange } from "../src/server/sync-range";
import { DbSyncService } from "../src/server/sync-service";
import { salesSyncRange, syncTuegoSales, TUEGO_SALES_BRANDS } from "../src/server/tuego-sales";
import { refreshCompanies } from "../src/server/companies";

// Sync now, optionally over a longer window (backfill). Same work as the daily cron.
//   pnpm --filter @tuego/web sync                      last SYNC_LOOKBACK_DAYS days, all sources
//   pnpm --filter @tuego/web sync --days 120           backfill 120 days
//   pnpm --filter @tuego/web sync --days 120 --platform linkedin
//   pnpm --filter @tuego/web sync --days 90 --brand cav     another brand (default tuego)
//   pnpm --filter @tuego/web sync --brand nfc --platform tuego_sales   only NFC's TUEGO Sales numbers (at most 92 days)
// Added companies (Settings → "+ Add company") are known only once read from the database.
await refreshCompanies(true);
const { values } = parseArgs({ options: { days: { type: "string" }, platform: { type: "string" }, brand: { type: "string" } } });
const brand = values.brand ?? DEFAULT_BRAND;
if (!isBrandId(brand)) throw new Error(`Unknown brand ${brand}`);
const days = Number(values.days ?? process.env.SYNC_LOOKBACK_DAYS ?? 7);
const range = syncRange(brand, days);
const db = getDb(brand);
const service = new DbSyncService(db, undefined, brand);
const only = values.platform as Platform | "ga4" | "tuego_sales" | undefined;

const jobs = [];
for (const p of PLATFORMS) if (!only || only === p) jobs.push(await service.syncPlatform({ platform: p, range }, "manual", "cli"));
if (!only || only === "ga4") jobs.push(await syncAnalytics(db, range, "manual", "cli", undefined, brand));
if ((!only || only === "tuego_sales") && TUEGO_SALES_BRANDS.includes(brand)) jobs.push(await syncTuegoSales(db, brand, salesSyncRange(days), "manual", "cli"));
for (const j of jobs) {
  const p = (j.params as { platform?: string; source?: string }).platform ?? (j.params as { source?: string }).source;
  console.log(`${p}: ${j.status}${j.error ? ` (${j.error.slice(0, 160)})` : ""}${j.result ? ` ${JSON.stringify(j.result)}` : ""}`);
}
console.log(`${brand}: range ${range.from} to ${range.to}`);
process.exit(0);
