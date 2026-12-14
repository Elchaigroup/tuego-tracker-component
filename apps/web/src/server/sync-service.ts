import { and, eq, gte, lte, notInArray, sql } from "drizzle-orm";
import {
  addObservedCount,
  PLATFORMS,
  type Platform,
  type DateRange,
  type JobRecord,
  type JobTrigger,
  type PlatformSyncParams,
  type SyncResult,
  type SyncService,
  toAed,
} from "@tuego/core";
import type { Db } from "@/db/client";
import { adCampaigns, adCreatives, adInsightsDaily, jobs, platformConnections } from "@/db/schema";
import { env } from "@/lib/env";
import { DEFAULT_BRAND, includesReportSource, type BrandId } from "@/lib/brands";
import { adState, campaignState } from "@tuego/ui";
import { ConnectorError, metaUsage, type CampaignInfo } from "@tuego/connectors";
import { isHr } from "@/lib/hr";
import { needsReconnect } from "./connection-alerts";
import { connectorFromEnv, freshAccessToken, getConnection, type ConnectorFactory } from "./connections";

/**
 * The status to show for an ad: its own, except that an ad set to run inside a paused or ended campaign does not
 * run either, so it takes the campaign's status (as the platforms' own dashboards show it).
 */
export function effectiveAdStatus(adStatus: string | null | undefined, campaignStatus: string | null | undefined): string | null {
  if (adState(adStatus) === "active" && campaignState(campaignStatus) !== "active" && campaignState(campaignStatus) !== "unknown") return campaignStatus ?? null;
  return adStatus ?? null;
}

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * A campaign switched on with none of its ads running doesn't run either: every ad paused, ended or deleted (or past
 * its end date). It shows as paused when an ad is only paused, otherwise as ended. A campaign with no ads listed keeps
 * the platform's status.
 */
export function effectiveCampaignStatus(status: string, adStatuses: (string | null | undefined)[]): string {
  if (campaignState(status) !== "active" || !adStatuses.length) return status;
  const states = adStatuses.map(adState);
  if (states.some((st) => st === "active" || st === "unknown")) return status;
  return states.includes("paused") ? "PAUSED" : "COMPLETED";
}

/** Saves campaigns and ads with their statuses, and closes the ones the platform no longer returns. Returns how many campaigns closed. */
async function saveCampaigns(tx: Tx, platform: Platform, campaigns: CampaignInfo[], now: string): Promise<number> {
  const adsListed = campaigns.some((c) => c.creatives.length > 0);
  let removedCampaigns = 0;
  for (const c of campaigns) {
    await tx
      .insert(adCampaigns)
      .values({ platform, id: c.id, name: c.name, status: effectiveCampaignStatus(c.status, c.creatives.map((cr) => cr.status)), detectedUtmCampaign: c.utmCampaigns ?? null, startedAt: c.startedAt ?? null, updatedAt: now })
      .onConflictDoUpdate({
        target: [adCampaigns.platform, adCampaigns.id],
        set: {
          name: c.name,
          status: sql`excluded.status`,
          detectedUtmCampaign: c.utmCampaigns ?? null,
          // Keep a known start date if a later sync doesn't return one.
          startedAt: sql`coalesce(excluded.started_at, ${adCampaigns.startedAt})`,
          updatedAt: now,
          isSample: false,
        },
      });
    for (const cr of c.creatives) {
      const status = effectiveAdStatus(cr.status, c.status);
      await tx
        .insert(adCreatives)
        .values({ platform, id: cr.id, campaignId: c.id, name: cr.name, detectedUtmContent: cr.utmContent ?? null, preview: cr.preview ?? null, status, startedAt: cr.startedAt ?? null, updatedAt: now })
        .onConflictDoUpdate({
          target: [adCreatives.platform, adCreatives.id],
          set: {
            name: cr.name,
            campaignId: c.id,
            // Keep every utm_content an ad has ever used. When an ad is republished under a new tag, the old tag
            // stays shared with the original ad, so earlier enquiries stay at campaign level instead of moving to
            // whichever ad still holds the old tag.
            detectedUtmContent: sql`(select array(select distinct t from unnest(coalesce(${adCreatives.detectedUtmContent}, '{}'::text[]) || coalesce(excluded.detected_utm_content, '{}'::text[])) as t order by t))`,
            preview: cr.preview ?? null,
            status,
            startedAt: sql`coalesce(excluded.started_at, ${adCreatives.startedAt})`,
            updatedAt: now,
            isSample: false,
          },
        });
    }
    // An ad the platform no longer returns for this campaign was archived or deleted there. Keep it, with its
    // history, but as closed. A campaign that comes back with no ads at all has had them all deleted, as long as the
    // platform listed ads somewhere in the account, so one empty answer from a glitch never closes everything.
    const returned = c.creatives.map((cr) => cr.id);
    if (returned.length || adsListed) {
      await tx
        .update(adCreatives)
        .set({ status: "REMOVED", updatedAt: now })
        .where(
          and(
            eq(adCreatives.platform, platform),
            eq(adCreatives.campaignId, c.id),
            eq(adCreatives.isSample, false),
            sql`${adCreatives.status} is distinct from 'REMOVED'`,
            ...(returned.length ? [notInArray(adCreatives.id, returned)] : []),
          ),
        );
    }
  }
  // A campaign the platform no longer returns was deleted there (or archived and hidden): close it and its ads.
  // Only when the platform returned some campaigns, so an empty answer never closes the whole account.
  const returnedCampaigns = campaigns.map((c) => c.id);
  if (returnedCampaigns.length) {
    const gone = and(eq(adCampaigns.platform, platform), eq(adCampaigns.isSample, false), notInArray(adCampaigns.id, returnedCampaigns), sql`${adCampaigns.status} is distinct from 'REMOVED'`);
    const closed = await tx.update(adCampaigns).set({ status: "REMOVED", updatedAt: now }).where(gone).returning({ id: adCampaigns.id });
    await tx
      .update(adCreatives)
      .set({ status: "REMOVED", updatedAt: now })
      .where(and(eq(adCreatives.platform, platform), eq(adCreatives.isSample, false), notInArray(adCreatives.campaignId, returnedCampaigns), sql`${adCreatives.status} is distinct from 'REMOVED'`));
    removedCampaigns = closed.length;
  }
  return removedCampaigns;
}

/**
 * How often the automatic sync may call each platform. Google Ads' API allows the tracker's developer token 2,880
 * operations a day ("explorer access"), shared by every brand and HR; a sync uses about 7, so Google runs every 30
 * minutes and its statuses come with that sync rather than every minute. The others allow far more.
 */
// The HR copy reads the same TUEGO Meta account as the tracker: it reads Meta every 30 minutes and leaves statuses to the
// tracker's pace, so the two together stay well inside Meta's per-account limit.
export const AUTO_SYNC_EVERY_MIN: Partial<Record<Platform, number>> = { google_ads: 30, meta: isHr() ? 30 : 10 };
export const NO_STATUS_REFRESH: ReadonlySet<Platform> = new Set<Platform>(isHr() ? ["google_ads", "meta"] : ["google_ads"]);

/** Meta usage, in percent of its limit, at which the automatic sync holds back until the account has room again. */
export const META_HOLD_AT = 75;

/**
 * True while Meta reported the ad account near its limit: skip this run rather than push it over. Holds for Meta's
 * own regain time, or 15 minutes, after the last reading; the next call then reads fresh usage.
 */
export function metaNearLimit(accountId: string | null | undefined, now = Date.now()): boolean {
  if (!accountId) return false;
  const u = metaUsage(accountId);
  if (!u || u.pct < META_HOLD_AT) return false;
  return now - u.at < Math.max(u.regainMinutes, 15) * 60_000;
}
/**
 * Meta limits calls per ad account, and the HR copy reads the same TUEGO account: its statuses are refreshed every 5
 * minutes, not every minute (12 Dec 2026: "too many calls to this ad-account" with both on a one-minute pace).
 */
export const STATUS_REFRESH_EVERY_MIN: Partial<Record<Platform, number>> = { meta: 5 };

// When a platform says "too many requests", nothing calls it again before the time it gives. Kept on globalThis so every
// copy of this module in the server process shares it; one developer token serves every brand.
// Keyed by brand and platform: Meta's limit is per ad account, so one brand's pause never stops another's sync.
const store = globalThis as unknown as { __ttPausedUntil?: Map<string, number>; __ttStatusAt?: Map<string, number> };
const pausedUntil = (store.__ttPausedUntil ??= new Map<string, number>());
const statusAt = (store.__ttStatusAt ??= new Map<string, number>());

/** For a "too many requests" answer, when to try again: the platform's own retry delay, else in 30 minutes. Null otherwise. */
export function retryAt(err: unknown, now = Date.now()): number | null {
  const status = err instanceof ConnectorError ? err.status : undefined;
  const text = `${err instanceof Error ? err.message : String(err)} ${err instanceof ConnectorError ? (err.body ?? "") : ""}`;
  // Meta's own words and codes: "too many calls to this ad-account" (code 17, 80000-80014), "user request limit" (code 17).
  if (status !== 429 && !/RESOURCE_EXHAUSTED|rate limit|too many requests|too many calls|request limit reached|"code":\s*(4|17|32|613|80\d{3})\b/i.test(text)) return null;
  const delay = Number(text.match(/"retryDelay":\s*"(\d+)s"/)?.[1] ?? text.match(/Retry in (\d+) seconds/i)?.[1] ?? 1800);
  return now + Math.min(Math.max(delay, 60), 26 * 3600) * 1000;
}

/** The connection's error for a paused platform: the alerts read the time back from it. */
export const pausedError = (until: number, message: string) => `rate_limited until ${new Date(until).toISOString()}: ${message}`.slice(0, 1000);

/** The pause saved on a connection ("rate_limited until <time>: …"), so a restart doesn't call a limited platform again. */
export function pausedByNote(lastError: string | null | undefined, now = Date.now()): boolean {
  const until = lastError?.match(/^rate_limited until (\S+): /)?.[1];
  return !!until && Date.parse(until) > now;
}

export function pausedPlatformUntil(brand: string, platform: Platform, now = Date.now()): number | null {
  const until = pausedUntil.get(`${brand}:${platform}`);
  return until && until > now ? until : null;
}

/** The connection's note while a platform answers only part of a sync; the alerts read it. Cleared by the next full sync. */
export const PARTIAL_NOTE = "partial: the platform answered spend, impressions and clicks only; other figures kept as last known";

type JobRow = typeof jobs.$inferSelect;

const toRecord = (j: JobRow): JobRecord => ({
  id: j.id,
  kind: j.kind,
  status: j.status,
  trigger: j.trigger,
  params: j.params,
  result: j.result,
  error: j.error,
  scheduledFor: j.scheduledFor,
  startedAt: j.startedAt,
  finishedAt: j.finishedAt,
  createdBy: j.createdBy,
});

/**
 * Postgres-backed SyncService. Every run is a row in `jobs`. Vercel Cron calls syncAll today;
 * a phase-two scheduler can call the same methods (trigger "scheduler").
 */
export class DbSyncService implements SyncService {
  constructor(
    private readonly db: Db,
    private readonly connectors?: ConnectorFactory,
    private readonly brand: BrandId = DEFAULT_BRAND,
  ) {}

  async syncAll(range: DateRange, trigger: JobTrigger, actor?: string): Promise<JobRecord[]> {
    const out: JobRecord[] = [];
    for (const platform of PLATFORMS) {
      if (!includesReportSource(this.brand, platform) || !env.platformEnabled(platform)) continue;
      if (trigger === "cron" && (pausedPlatformUntil(this.brand, platform) || (await this.syncedWithin(platform, AUTO_SYNC_EVERY_MIN[platform])))) continue;
      if (trigger === "cron") {
        const c = await getConnection(this.db, platform);
        if (pausedByNote(c?.lastError) || (platform === "meta" && metaNearLimit(c?.accountId))) continue;
      }
      out.push(await this.syncPlatform({ platform, range }, trigger, actor));
    }
    return out;
  }

  /** True when the platform last synced (or tried to) less than `minutes` ago. */
  private async syncedWithin(platform: Platform, minutes: number | undefined): Promise<boolean> {
    if (!minutes) return false;
    const since = new Date(Date.now() - minutes * 60_000).toISOString();
    const [row] = await this.db
      .select({ id: jobs.id })
      .from(jobs)
      .where(and(eq(jobs.kind, "platform_sync"), sql`${jobs.params}->>'platform' = ${platform}`, gte(jobs.startedAt, since), sql`${jobs.status} in ('succeeded', 'failed', 'running')`))
      .limit(1);
    return Boolean(row);
  }

  /**
   * Refreshes only campaign and ad statuses (paused, ended, deleted), for every connected platform: a few light calls, run
   * every few minutes so a change made on a platform shows quickly. Spend and results stay with the full sync. Writes no
   * job rows; a platform that fails is skipped until the next run.
   */
  async refreshStatuses(): Promise<{ platform: Platform; campaigns?: number; error?: string }[]> {
    const out: { platform: Platform; campaigns?: number; error?: string }[] = [];
    for (const platform of PLATFORMS) {
      if (!includesReportSource(this.brand, platform) || !env.platformEnabled(platform)) continue;
      if (NO_STATUS_REFRESH.has(platform) || pausedPlatformUntil(this.brand, platform)) continue;
      const every = STATUS_REFRESH_EVERY_MIN[platform];
      const key = `${this.brand}:${platform}`;
      if (every && Date.now() - (statusAt.get(key) ?? 0) < every * 60_000 - 5_000) continue;
      statusAt.set(key, Date.now());
      const connector = (this.connectors ?? ((p) => connectorFromEnv(p, this.brand)))(platform);
      const connection = await getConnection(this.db, platform);
      if (!connector || !connection?.accessTokenEnc || !connection.accountId) continue;
      if (pausedByNote(connection.lastError) || (platform === "meta" && metaNearLimit(connection.accountId))) continue;
      try {
        const accessToken = await freshAccessToken(this.db, connector, connection);
        const campaigns = await connector.fetchCampaigns({ accessToken, accountId: connection.accountId });
        const now = new Date().toISOString();
        await this.db.transaction((tx) => saveCampaigns(tx, platform, campaigns, now));
        // The login works again: clear a sign-in error (an error of another kind is the full sync's to clear).
        if (needsReconnect(connection.lastError)) {
          await this.db.update(platformConnections).set({ lastError: null, updatedAt: now }).where(eq(platformConnections.platform, platform));
        }
        out.push({ platform, campaigns: campaigns.length });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const until = retryAt(err);
        if (until) {
          pausedUntil.set(`${this.brand}:${platform}`, until);
          await this.db.update(platformConnections).set({ lastError: pausedError(until, message), updatedAt: new Date().toISOString() }).where(eq(platformConnections.platform, platform));
          out.push({ platform, error: message.slice(0, 300) });
          continue;
        }
        // Only a sign-in problem is recorded from here, so it shows as "reconnect" within a minute; a passing hiccup is not.
        if (needsReconnect(message)) {
          await this.db.update(platformConnections).set({ lastError: message.slice(0, 1000), updatedAt: new Date().toISOString() }).where(eq(platformConnections.platform, platform));
        }
        out.push({ platform, error: message.slice(0, 300) });
      }
    }
    return out;
  }

  async syncPlatform(params: PlatformSyncParams, trigger: JobTrigger, actor?: string): Promise<JobRecord> {
    const { platform, range } = params;
    const [job] = await this.db
      .insert(jobs)
      .values({ kind: "platform_sync", status: "running", trigger, params, startedAt: new Date().toISOString(), createdBy: actor ?? null })
      .returning();
    const finish = async (status: JobRow["status"], fields: { result?: unknown; error?: string | null }) => {
      const [row] = await this.db
        .update(jobs)
        .set({ status, result: fields.result ?? null, error: fields.error ?? null, finishedAt: new Date().toISOString() })
        .where(eq(jobs.id, job!.id))
        .returning();
      return toRecord(row!);
    };

    if (!includesReportSource(this.brand, platform)) return finish("skipped", { error: "Platform is outside this brand's reporting scope" });
    const connector = (this.connectors ?? ((p) => connectorFromEnv(p, this.brand)))(platform);
    const connection = await getConnection(this.db, platform);
    if (!env.platformEnabled(platform)) return finish("skipped", { error: "Platform is switched off" });
    if (!connector) return finish("skipped", { error: "Platform credentials are not configured" });
    if (!connection?.accessTokenEnc) return finish("skipped", { error: "Not connected" });
    if (!connection.accountId) return finish("skipped", { error: "No ad account chosen" });

    try {
      const accessToken = await freshAccessToken(this.db, connector, connection);
      const ctx = { accessToken, accountId: connection.accountId };
      const campaigns = await connector.fetchCampaigns(ctx);
      const insights = await connector.fetchDailyInsights(ctx, range);
      const now = new Date().toISOString();

      let removedCampaigns = 0;
      await this.db.transaction(async (tx) => {
        removedCampaigns = await saveCampaigns(tx, platform, campaigns, now);
        // When the platform could give only spend, impressions and clicks, keep each day's last known other figures.
        const partial = insights.some((i) => i.partial);
        const known = new Map<string, typeof adInsightsDaily.$inferSelect>();
        if (partial) {
          const old = await tx
            .select()
            .from(adInsightsDaily)
            .where(and(eq(adInsightsDaily.platform, platform), gte(adInsightsDaily.date, range.from), lte(adInsightsDaily.date, range.to)));
          for (const o of old) known.set(`${o.date}|${o.campaignId}|${o.creativeId}`, o);
        }
        // Platforms restate recent days, so replace the whole window.
        await tx
          .delete(adInsightsDaily)
          .where(and(eq(adInsightsDaily.platform, platform), gte(adInsightsDaily.date, range.from), lte(adInsightsDaily.date, range.to)));
        // Sum rows that share a key (e.g. the same ad in two ad groups) so each key is inserted once.
        const byKey = new Map<string, typeof adInsightsDaily.$inferInsert>();
        // Spend is kept in AED: a platform that reports in USD (e.g. a Microsoft account billed in dollars) is converted at the peg.
        for (const fetched of insights) {
          const was = fetched.partial ? known.get(`${fetched.date}|${fetched.campaignId}|${fetched.creativeId ?? ""}`) : undefined;
          const raw = fetched.partial
            ? {
                ...fetched,
                videoViews: was?.videoViews ?? 0,
                conversions: was?.conversions ?? 0,
                outboundClicks: was?.outboundClicks ?? null,
                landingPageViews: was?.landingPageViews ?? null,
                metaWebsiteRegistrations: was?.metaWebsiteRegistrations ?? null,
              }
            : fetched;
          const aed = toAed(raw.spend, raw.currency);
          const i = { ...raw, spend: aed.amount, currency: aed.currency };
          const creativeId = i.creativeId ?? "";
          const key = `${i.date}|${i.campaignId}|${creativeId}`;
          const row = byKey.get(key);
          if (row) {
            row.spend = (row.spend ?? 0) + i.spend;
            row.impressions = (row.impressions ?? 0) + i.impressions;
            row.clicks = (row.clicks ?? 0) + i.clicks;
            row.outboundClicks = addObservedCount(row.outboundClicks, i.outboundClicks);
            row.landingPageViews = addObservedCount(row.landingPageViews, i.landingPageViews);
            row.videoViews = (row.videoViews ?? 0) + i.videoViews;
            row.metaWebsiteRegistrations = addObservedCount(row.metaWebsiteRegistrations, i.metaWebsiteRegistrations);
            row.conversions = (row.conversions ?? 0) + i.conversions;
          } else {
            byKey.set(key, {
              platform,
              date: i.date,
              campaignId: i.campaignId,
              creativeId,
              spend: i.spend,
              currency: i.currency,
              impressions: i.impressions,
              clicks: i.clicks,
              outboundClicks: i.outboundClicks ?? null,
              landingPageViews: i.landingPageViews ?? null,
              videoViews: i.videoViews,
              conversions: i.conversions,
              metaWebsiteRegistrations: i.metaWebsiteRegistrations ?? null,
              jobId: job!.id,
              syncedAt: now,
            });
          }
        }
        const rows = [...byKey.values()];
        for (let k = 0; k < rows.length; k += 500) {
          await tx.insert(adInsightsDaily).values(rows.slice(k, k + 500));
        }
        await tx
          .update(platformConnections)
          .set({ lastError: partial ? PARTIAL_NOTE : null, updatedAt: now })
          .where(eq(platformConnections.platform, platform));
      });

      const result: SyncResult & { removedCampaigns: number } = { platform, range, campaigns: campaigns.length, insightRows: insights.length, removedCampaigns };
      return finish("succeeded", { result });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const until = retryAt(err);
      if (until) pausedUntil.set(`${this.brand}:${platform}`, until);
      await this.db
        .update(platformConnections)
        .set({ lastError: until ? pausedError(until, message) : message.slice(0, 1000), updatedAt: new Date().toISOString() })
        .where(eq(platformConnections.platform, platform));
      return finish("failed", { error: (until ? pausedError(until, message) : message).slice(0, 2000) });
    }
  }
}

export async function recentJobs(db: Db, limit = 20) {
  return (await db.select().from(jobs).orderBy(sql`${jobs.createdAt} desc`).limit(limit)).map(toRecord);
}
