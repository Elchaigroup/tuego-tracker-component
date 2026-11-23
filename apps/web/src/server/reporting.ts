import { and, eq, gte, lte, sql } from "drizzle-orm";
import { buildPerformanceReport, isoDate, type DateRange, type InsightRow, type PerformanceReport, type Platform } from "@tuego/core";
import type { Db } from "@/db/client";
import { adCampaigns, adCreatives, adInsightsDaily, enquiries } from "@/db/schema";

export interface DashboardData {
  range: DateRange;
  report: PerformanceReport;
  currencies: string[];
  hasSampleData: boolean;
  allEnquiries: number;
}

const compact = (...values: (string | null | undefined)[]) => values.filter((v): v is string => Boolean(v));

/** Load spend and enquiries for the range and join them by utm_campaign / utm_content. Dates are UTC. */
export async function loadDashboard(db: Db, range: DateRange): Promise<DashboardData> {
  const insightRows = await db
    .select({
      platform: adInsightsDaily.platform,
      campaignId: adInsightsDaily.campaignId,
      creativeId: adInsightsDaily.creativeId,
      spend: adInsightsDaily.spend,
      currency: adInsightsDaily.currency,
      impressions: adInsightsDaily.impressions,
      clicks: adInsightsDaily.clicks,
      conversions: adInsightsDaily.conversions,
      isSample: adInsightsDaily.isSample,
      campaignName: adCampaigns.name,
      campaignUtm: adCampaigns.utmCampaign,
      creativeName: adCreatives.name,
      creativeUtm: adCreatives.utmContent,
    })
    .from(adInsightsDaily)
    .leftJoin(adCampaigns, and(eq(adCampaigns.platform, adInsightsDaily.platform), eq(adCampaigns.id, adInsightsDaily.campaignId)))
    .leftJoin(adCreatives, and(eq(adCreatives.platform, adInsightsDaily.platform), eq(adCreatives.id, adInsightsDaily.creativeId)))
    .where(and(gte(adInsightsDaily.date, range.from), lte(adInsightsDaily.date, range.to)));

  const insights: InsightRow[] = insightRows.map((r) => ({
    platform: r.platform,
    campaignId: r.campaignId,
    campaignName: r.campaignName ?? r.campaignId,
    // Match on the explicit tag first, then the platform ID, then the name.
    utmCampaign: compact(r.campaignUtm, r.campaignId, r.campaignName),
    creativeId: r.creativeId || null,
    creativeName: r.creativeName ?? (r.creativeId || null),
    utmContent: r.creativeId ? compact(r.creativeUtm, r.creativeId, r.creativeName) : null,
    spend: Number(r.spend),
    impressions: r.impressions,
    clicks: r.clicks,
    conversions: Number(r.conversions),
  }));

  const enquiryRows = await db
    .select({
      contactId: enquiries.contactId,
      utmCampaign: enquiries.utmCampaign,
      utmContent: enquiries.utmContent,
      status: enquiries.status,
      isSpam: enquiries.isSpam,
      isSample: enquiries.isSample,
    })
    .from(enquiries)
    .where(and(gte(enquiries.submittedAt, `${range.from}T00:00:00Z`), sql`${enquiries.submittedAt} < (${range.to}::date + 1)::timestamptz`));

  return {
    range,
    report: buildPerformanceReport(insights, enquiryRows),
    currencies: [...new Set(insightRows.map((r) => r.currency))],
    hasSampleData: insightRows.some((r) => r.isSample) || enquiryRows.some((r) => r.isSample),
    allEnquiries: enquiryRows.filter((e) => !e.isSpam).length,
  };
}

export async function listCampaignMappings(db: Db) {
  return db.select().from(adCampaigns).orderBy(adCampaigns.platform, adCampaigns.name);
}

export async function setCampaignUtm(db: Db, platform: Platform, id: string, utm: string | null) {
  await db
    .update(adCampaigns)
    .set({ utmCampaign: utm, updatedAt: new Date().toISOString() })
    .where(and(eq(adCampaigns.platform, platform), eq(adCampaigns.id, id)));
}

/** The last `days` days including today (UTC). */
export function lastDays(days: number, now = new Date()): DateRange {
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - (days - 1)));
  return { from: isoDate(from), to: isoDate(now) };
}
