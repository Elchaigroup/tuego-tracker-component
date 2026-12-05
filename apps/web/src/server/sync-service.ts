import { and, eq, gte, lte, notInArray, sql } from "drizzle-orm";
import {
  addObservedCount,
  PLATFORMS,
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
import { connectorFromEnv, freshAccessToken, getConnection, type ConnectorFactory } from "./connections";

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
      out.push(await this.syncPlatform({ platform, range }, trigger, actor));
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

      await this.db.transaction(async (tx) => {
        for (const c of campaigns) {
          await tx
            .insert(adCampaigns)
            .values({ platform, id: c.id, name: c.name, status: c.status, detectedUtmCampaign: c.utmCampaigns ?? null, updatedAt: now })
            .onConflictDoUpdate({
              target: [adCampaigns.platform, adCampaigns.id],
              set: { name: c.name, status: c.status, detectedUtmCampaign: c.utmCampaigns ?? null, updatedAt: now, isSample: false },
            });
          for (const cr of c.creatives) {
            await tx
              .insert(adCreatives)
              .values({ platform, id: cr.id, campaignId: c.id, name: cr.name, detectedUtmContent: cr.utmContent ?? null, preview: cr.preview ?? null, status: cr.status ?? null, updatedAt: now })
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
                  status: cr.status ?? null,
                  updatedAt: now,
                  isSample: false,
                },
              });
          }
          // An ad the platform no longer returns for this campaign was archived or deleted there (Meta and Google leave
          // them out). Keep it, with its history, but as closed. Only when the platform listed some of the campaign's ads,
          // so an empty answer never closes everything.
          const returned = c.creatives.map((cr) => cr.id);
          if (returned.length) {
            await tx
              .update(adCreatives)
              .set({ status: "REMOVED", updatedAt: now })
              .where(and(eq(adCreatives.platform, platform), eq(adCreatives.campaignId, c.id), eq(adCreatives.isSample, false), notInArray(adCreatives.id, returned)));
          }
        }
        // Platforms restate recent days, so replace the whole window.
        await tx
          .delete(adInsightsDaily)
          .where(and(eq(adInsightsDaily.platform, platform), gte(adInsightsDaily.date, range.from), lte(adInsightsDaily.date, range.to)));
        // Sum rows that share a key (e.g. the same ad in two ad groups) so each key is inserted once.
        const byKey = new Map<string, typeof adInsightsDaily.$inferInsert>();
        // Spend is kept in AED: a platform that reports in USD (e.g. a Microsoft account billed in dollars) is converted at the peg.
        for (const raw of insights) {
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
        await tx.update(platformConnections).set({ lastError: null, updatedAt: now }).where(eq(platformConnections.platform, platform));
      });

      const result: SyncResult = { platform, range, campaigns: campaigns.length, insightRows: insights.length };
      return finish("succeeded", { result });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await this.db
        .update(platformConnections)
        .set({ lastError: message.slice(0, 1000), updatedAt: new Date().toISOString() })
        .where(eq(platformConnections.platform, platform));
      return finish("failed", { error: message.slice(0, 2000) });
    }
  }
}

export async function recentJobs(db: Db, limit = 20) {
  return (await db.select().from(jobs).orderBy(sql`${jobs.createdAt} desc`).limit(limit)).map(toRecord);
}
