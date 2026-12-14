import { and, eq, lt, sql } from "drizzle-orm";
import { PLATFORMS, type Platform } from "@tuego/core";
import type { Db } from "@/db/client";
import { jobs } from "@/db/schema";
import { getDb } from "@/db/client";
import { brands, includesReportSource, type BrandId } from "@/lib/brands";
import { env } from "@/lib/env";
import { refreshCompanies } from "./companies";
import { listConnections } from "./connections";

export type AlertKind = "reconnect" | "limited" | "expiring" | "choose_account" | "outage" | "partial" | "failing" | "stale";

export interface ConnectionAlert {
  brandId: BrandId;
  brandName: string;
  platform: Platform;
  kind: AlertKind;
  /** The platform's own error, for the hover text. */
  detail?: string;
  /** When the login stops working, for "expiring"; when the platform takes requests again, for "limited". */
  expiresAt?: string;
  /** The last successful sync, for "stale". */
  lastSync?: string;
}

/**
 * True for an error that only signing in again fixes: an expired or revoked login, a refused token renewal, or missing
 * permission. Network hiccups and platform outages are not: the next run usually succeeds on its own.
 */
/** An error the platform says is on its side and passing: nothing to reconnect, the next runs catch up. */
export function isOutage(error: string | null | undefined): boolean {
  return !!error && /temporarily unavailable|intermittent error|service unavailable|internal (server )?error|API 5\d\d\b/i.test(error);
}

export function needsReconnect(error: string | null | undefined): boolean {
  if (!error || error.startsWith("rate_limited") || error.startsWith("partial:") || isOutage(error)) return false;
  return /token|oauth|unauthori[sz]ed|invalid_grant|AADSTS|revoked|expired|reconnect|permission|not available to the signed-in user|API (400|401|403)(: [^\n]*?)? for https:\/\/(login\.microsoftonline\.com|oauth2\.googleapis\.com|www\.linkedin\.com\/oauth)|error (40100|40101|40102|40104|40105)|code":\s*190/i.test(error);
}

const WARN_DAYS = 7;
/** The sync runs every 5 minutes (Google Ads every 30); data older than this means it has stopped. */
export const STALE_MINUTES = 30;
/** How long a platform may go without a successful sync, while erroring, before it shows as failing. */
export const FAILING_MINUTES = 20;
const STALE_MINUTES_FOR: Partial<Record<Platform, number>> = { google_ads: 75 };

/** What needs someone's attention in one brand's ad connections, most urgent first. */
export function alertsFor(
  brandId: BrandId,
  brandName: string,
  connections: Awaited<ReturnType<typeof listConnections>>,
  now = Date.now(),
  lastSync: Partial<Record<Platform, string>> = {},
): ConnectionAlert[] {
  const out: ConnectionAlert[] = [];
  for (const platform of PLATFORMS) {
    if (!env.platformEnabled(platform) || !includesReportSource(brandId, platform)) continue;
    const c = connections.find((x) => x.platform === platform);
    if (!c?.accessTokenEnc) continue;
    const base = { brandId, brandName, platform };
    // The platform asked us to slow down: nothing to fix, it resumes on its own at the time it gave.
    const limited = c.lastError?.match(/^rate_limited until (\S+): /);
    if (limited) {
      if (Date.parse(limited[1]!) > now) out.push({ ...base, kind: "limited", expiresAt: limited[1]!, detail: c.lastError!.slice(0, 300) });
      continue;
    }
    if (c.lastError && needsReconnect(c.lastError)) {
      out.push({ ...base, kind: "reconnect", detail: c.lastError.slice(0, 300) });
      continue;
    }
    if (!c.accountId) {
      out.push({ ...base, kind: "choose_account" });
      continue;
    }
    // The login itself ends: the refresh token's end, or the access token's when there is nothing to renew it with
    // (Meta renews its own token, so it never gets here).
    const ends = c.refreshTokenEnc ? c.refreshTokenExpiresAt : platform === "meta" ? null : c.tokenExpiresAt;
    const endsAt = ends ? Date.parse(ends) : NaN;
    if (Number.isFinite(endsAt) && endsAt - now < WARN_DAYS * 86_400_000) {
      out.push({ ...base, kind: endsAt <= now ? "reconnect" : "expiring", expiresAt: ends! });
      continue;
    }
    const last = lastSync[platform];
    const since = last ? Date.parse(last) : Date.parse(c.connectedAt ?? "");
    // Synced, but the platform could give only part of the figures: say what is current and what is kept.
    if (c.lastError?.startsWith("partial:")) {
      out.push({ ...base, kind: "partial" });
      continue;
    }
    // One failed run among many good ones is a passing hiccup the next run fixes: flag it only once the platform has gone
    // FAILING_MINUTES without a successful sync.
    if (c.lastError) {
      if (!Number.isFinite(since) || now - since > FAILING_MINUTES * 60_000) out.push({ ...base, kind: isOutage(c.lastError) ? "outage" : "failing", detail: c.lastError.slice(0, 300) });
      continue;
    }
    // Connected and without errors, yet no fresh data: the automatic sync itself has stopped.
    if (Number.isFinite(since) && now - since > (STALE_MINUTES_FOR[platform] ?? STALE_MINUTES) * 60_000) out.push({ ...base, kind: "stale", lastSync: last });
  }
  const order: AlertKind[] = ["reconnect", "choose_account", "limited", "outage", "partial", "expiring", "failing", "stale"];
  return out.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
}

/** When each platform last synced successfully. */
export async function lastSyncs(db: Db): Promise<Partial<Record<Platform, string>>> {
  const rows = await db
    .select({ platform: sql<string>`${jobs.params}->>'platform'`, at: sql<string>`max(${jobs.finishedAt})` })
    .from(jobs)
    .where(and(eq(jobs.kind, "platform_sync"), eq(jobs.status, "succeeded")))
    .groupBy(sql`${jobs.params}->>'platform'`);
  return Object.fromEntries(rows.filter((r) => r.platform && r.at).map((r) => [r.platform, new Date(r.at).toISOString()]));
}

/** Connection problems in every brand of this tracker, so one seen from another brand isn't missed. */
export async function connectionAlerts(): Promise<ConnectionAlert[]> {
  await refreshCompanies();
  const all = await Promise.all(
    brands().map(async (b) => {
      try {
        const db = getDb(b.id);
        const [connections, last] = await Promise.all([listConnections(db), lastSyncs(db)]);
        return alertsFor(b.id, b.name, connections, Date.now(), last);
      } catch {
        // A company whose tables are still being set up has nothing to flag yet; never break every page over it.
        return [];
      }
    }),
  );
  return all.flat();
}

/** The latest successful ad sync in one brand, for "updated N minutes ago". */
export async function lastAdSync(db: Db): Promise<string | null> {
  const times = Object.values(await lastSyncs(db));
  return times.length ? times.sort().at(-1)! : null;
}

/** Automatic sync records are kept 14 days; the ones a person started stay. Runs every 5 minutes add up otherwise. */
export async function pruneCronJobs(db: Db, days = 14): Promise<void> {
  const cutoff = new Date(Date.now() - days * 86_400_000).toISOString();
  await db.delete(jobs).where(and(eq(jobs.trigger, "cron"), lt(jobs.createdAt, cutoff)));
}
