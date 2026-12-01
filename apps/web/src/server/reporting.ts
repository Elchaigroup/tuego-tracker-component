import { and, eq, gte, lt, lte, sql } from "drizzle-orm";
import { buildPerformanceReport, isoDate, type DateRange, type InsightRow, type PerformanceReport, type Platform, type TrafficInput } from "@tuego/core";
import type { Db } from "@/db/client";
import { adCampaigns, adCreatives, adInsightsDaily, enquiries, siteTrafficDaily } from "@/db/schema";
import { DEFAULT_BRAND, includesReportSource, reportCampaignAliases, type BrandId } from "@/lib/brands";
import { dubaiDate, dubaiDayEnd, dubaiDayStart, REPORT_TIME_ZONE } from "./report-calendar";

export interface DashboardData {
  range: DateRange;
  report: PerformanceReport;
  currencies: string[];
  hasSampleData: boolean;
  allEnquiries: number;
  /** The joined ad rows and site sessions the report was built from, for views with their own counts (Recruiting). */
  insights: InsightRow[];
  sessions: TrafficInput[];
  /** GA4 sessions by campaign, source and medium. */
  traffic: { utmCampaign: string | null; utmSource: string | null; utmMedium: string | null; sessions: number; engagedSessions: number; totalUsers: number; keyEvents: number }[];
}

const compact = (...values: (string | null | undefined)[]) => values.filter((v): v is string => Boolean(v));
const noDelivery = { spend: 0, impressions: 0, clicks: 0, videoViews: 0, conversions: 0 };

/** Join enquiries by paid source and UTM tags. Provider date buckets keep the source timezone. */
export async function loadDashboard(db: Db, range: DateRange, { includeUndeliveredAds = false, brand = DEFAULT_BRAND }: { includeUndeliveredAds?: boolean; brand?: BrandId } = {}): Promise<DashboardData> {
  const allInsights = await db
    .select({
      platform: adInsightsDaily.platform,
      campaignId: adInsightsDaily.campaignId,
      creativeId: adInsightsDaily.creativeId,
      spend: adInsightsDaily.spend,
      currency: adInsightsDaily.currency,
      impressions: adInsightsDaily.impressions,
      clicks: adInsightsDaily.clicks,
      outboundClicks: adInsightsDaily.outboundClicks,
      landingPageViews: adInsightsDaily.landingPageViews,
      videoViews: adInsightsDaily.videoViews,
      conversions: adInsightsDaily.conversions,
      isSample: adInsightsDaily.isSample,
      campaignName: adCampaigns.name,
      campaignStatus: adCampaigns.status,
      campaignUtm: adCampaigns.utmCampaign,
      campaignDetected: adCampaigns.detectedUtmCampaign,
      creativeName: adCreatives.name,
      creativeUtm: adCreatives.utmContent,
      creativeDetected: adCreatives.detectedUtmContent,
      creativePreview: adCreatives.preview,
      creativeStatus: adCreatives.status,
    })
    .from(adInsightsDaily)
    .leftJoin(adCampaigns, and(eq(adCampaigns.platform, adInsightsDaily.platform), eq(adCampaigns.id, adInsightsDaily.campaignId)))
    .leftJoin(adCreatives, and(eq(adCreatives.platform, adInsightsDaily.platform), eq(adCreatives.id, adInsightsDaily.creativeId)))
    .where(and(gte(adInsightsDaily.date, range.from), lte(adInsightsDaily.date, range.to)));

  const insightRows = allInsights.filter((row) => includesReportSource(brand, row.platform));
  const insights: InsightRow[] = insightRows.map((r) => ({
    platform: r.platform,
    campaignId: r.campaignId,
    campaignName: r.campaignName ?? r.campaignId,
    campaignStatus: r.campaignStatus,
    // Use configured tags, tags read from ads, and literal platform IDs.
    utmCampaign: compact(r.campaignUtm, ...(r.campaignDetected ?? []), ...reportCampaignAliases(brand, r.platform, r.campaignId), r.campaignId),
    creativeId: r.creativeId || null,
    creativeName: r.creativeName ?? (r.creativeId || null),
    utmContent: r.creativeId ? compact(r.creativeUtm, ...(r.creativeDetected ?? []), r.creativeId) : null,
    preview: r.creativeId ? r.creativePreview : null,
    creativeStatus: r.creativeId ? r.creativeStatus : null,
    spend: Number(r.spend),
    impressions: r.impressions,
    clicks: r.clicks,
    outboundClicks: r.outboundClicks,
    landingPageViews: r.landingPageViews,
    videoViews: r.videoViews,
    conversions: Number(r.conversions),
  }));

  // Campaigns with no delivery in the range still appear (with zeros), so paused and ended ones stay visible.
  const withData = new Set(insights.map((i) => `${i.platform}:${i.campaignId}`));
  const allCampaigns = await db.select().from(adCampaigns);
  const adsByCampaign = new Map<string, (typeof adCreatives.$inferSelect)[]>();
  if (includeUndeliveredAds) {
    const ads = await db.select().from(adCreatives).orderBy(adCreatives.name, adCreatives.id);
    for (const ad of ads) {
      const key = `${ad.platform}:${ad.campaignId}`;
      const own = adsByCampaign.get(key);
      if (own) own.push(ad);
      else adsByCampaign.set(key, [ad]);
    }
  }
  const deliveredAds = new Set(includeUndeliveredAds
    ? insights.filter((i) => i.creativeId).map((i) => `${i.platform}:${i.campaignId}:${i.creativeId}`)
    : []);
  for (const c of allCampaigns) {
    if (!includesReportSource(brand, c.platform)) continue;
    const key = `${c.platform}:${c.id}`;
    const campaign = {
      platform: c.platform,
      campaignId: c.id,
      campaignName: c.name,
      campaignStatus: c.status,
      utmCampaign: compact(c.utmCampaign, ...(c.detectedUtmCampaign ?? []), ...reportCampaignAliases(brand, c.platform, c.id), c.id),
    };
    const ads = adsByCampaign.get(key) ?? [];
    for (const ad of ads) {
      if (deliveredAds.has(`${key}:${ad.id}`)) continue;
      insights.push({
        ...campaign,
        ...noDelivery,
        creativeId: ad.id,
        creativeName: ad.name ?? ad.id,
        preview: ad.preview,
        creativeStatus: ad.status,
        utmContent: compact(ad.utmContent, ...(ad.detectedUtmContent ?? []), ad.id),
      });
    }
    if (!withData.has(key) && ads.length === 0) {
      insights.push({ ...campaign, ...noDelivery, creativeId: null, creativeName: null, utmContent: null });
    }
  }

  const enquiryRows = await db
    .select({
      contactId: enquiries.contactId,
      utmSource: enquiries.utmSource,
      utmMedium: enquiries.utmMedium,
      walkthroughHeld: enquiries.walkthroughHeld,
      utmCampaign: enquiries.utmCampaign,
      utmContent: enquiries.utmContent,
      status: enquiries.status,
      isSpam: enquiries.isSpam,
      isSample: enquiries.isSample,
    })
    .from(enquiries)
    // Test records (preview deployments) never count in reporting.
    .where(and(eq(enquiries.isTest, false), gte(enquiries.submittedAt, dubaiDayStart(range.from)), lt(enquiries.submittedAt, dubaiDayEnd(range.to))));

  const trafficRows = await db
    .select({
      utmCampaign: siteTrafficDaily.utmCampaign,
      utmSource: siteTrafficDaily.utmSource,
      utmMedium: siteTrafficDaily.utmMedium,
      utmContent: siteTrafficDaily.utmContent,
      sessions: siteTrafficDaily.sessions,
      engagedSessions: siteTrafficDaily.engagedSessions,
      totalUsers: siteTrafficDaily.totalUsers,
      keyEvents: siteTrafficDaily.keyEvents,
      isSample: siteTrafficDaily.isSample,
    })
    .from(siteTrafficDaily)
    .where(and(gte(siteTrafficDaily.date, range.from), lte(siteTrafficDaily.date, range.to)));

  // Group for the traffic table (campaign × source × medium). Users are summed per day, so they over-count repeat visitors.
  const grouped = new Map<string, DashboardData["traffic"][number]>();
  for (const t of trafficRows) {
    const key = [t.utmCampaign, t.utmSource, t.utmMedium].join("|");
    const g = grouped.get(key) ?? { utmCampaign: t.utmCampaign || null, utmSource: t.utmSource || null, utmMedium: t.utmMedium || null, sessions: 0, engagedSessions: 0, totalUsers: 0, keyEvents: 0 };
    g.sessions += t.sessions;
    g.engagedSessions += t.engagedSessions;
    g.totalUsers += t.totalUsers;
    g.keyEvents += Number(t.keyEvents);
    grouped.set(key, g);
  }

  const sessions = trafficRows.map((t) => ({ utmSource: t.utmSource, utmMedium: t.utmMedium, utmCampaign: t.utmCampaign, utmContent: t.utmContent, sessions: t.sessions }));
  return {
    range,
    traffic: [...grouped.values()].sort((a, b) => b.sessions - a.sessions),
    report: buildPerformanceReport(insights, enquiryRows, undefined, sessions),
    insights,
    sessions,
    currencies: [...new Set(insightRows.map((r) => r.currency))],
    hasSampleData: insightRows.some((r) => r.isSample) || enquiryRows.some((r) => r.isSample) || trafficRows.some((r) => r.isSample),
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

/** The last `days` calendar days including today in Dubai. */
export function lastDays(days: number, now = new Date()): DateRange {
  const to = dubaiDate(now);
  const from = new Date(Date.parse(`${to}T00:00:00Z`) - (days - 1) * 86_400_000);
  return { from: isoDate(from), to };
}

/** The range of the same length immediately before `range`, for period-over-period changes. */
export function previousRange(range: DateRange): DateRange {
  const from = Date.parse(`${range.from}T00:00:00Z`);
  const to = Date.parse(`${range.to}T00:00:00Z`);
  const days = Math.round((to - from) / 86400_000) + 1;
  return { from: isoDate(new Date(from - days * 86400_000)), to: isoDate(new Date(from - 86400_000)) };
}

export interface DailySeries {
  dates: string[];
  spend: number[];
  clicks: number[];
  impressions: number[];
  sessions: number[];
  engagedSessions: number[];
  enquiries: number[];
  spendByPlatform: Record<string, number[]>;
}

/** Daily charts. Enquiries use Dubai days and the imports retain provider calendar days. */
export async function loadDailySeries(db: Db, range: DateRange, brand: BrandId = DEFAULT_BRAND): Promise<DailySeries> {
  const dates: string[] = [];
  for (let t = Date.parse(`${range.from}T00:00:00Z`); t <= Date.parse(`${range.to}T00:00:00Z`); t += 86400_000) dates.push(isoDate(new Date(t)));
  const idx = new Map(dates.map((d, i) => [d, i]));
  const zeros = () => dates.map(() => 0);
  const out: DailySeries = { dates, spend: zeros(), clicks: zeros(), impressions: zeros(), sessions: zeros(), engagedSessions: zeros(), enquiries: zeros(), spendByPlatform: {} };

  const ads = await db
    .select({
      date: adInsightsDaily.date,
      platform: adInsightsDaily.platform,
      spend: sql<number>`sum(${adInsightsDaily.spend})::float`,
      clicks: sql<number>`sum(${adInsightsDaily.clicks})::int`,
      impressions: sql<number>`sum(${adInsightsDaily.impressions})::int`,
    })
    .from(adInsightsDaily)
    .where(and(gte(adInsightsDaily.date, range.from), lte(adInsightsDaily.date, range.to)))
    .groupBy(adInsightsDaily.date, adInsightsDaily.platform);
  for (const r of ads) {
    if (!includesReportSource(brand, r.platform)) continue;
    const i = idx.get(r.date);
    if (i === undefined) continue;
    out.spend[i]! += r.spend;
    out.clicks[i]! += r.clicks;
    out.impressions[i]! += r.impressions;
    (out.spendByPlatform[r.platform] ??= zeros())[i]! += r.spend;
  }

  const traffic = await db
    .select({
      date: siteTrafficDaily.date,
      sessions: sql<number>`sum(${siteTrafficDaily.sessions})::int`,
      engaged: sql<number>`sum(${siteTrafficDaily.engagedSessions})::int`,
    })
    .from(siteTrafficDaily)
    .where(and(gte(siteTrafficDaily.date, range.from), lte(siteTrafficDaily.date, range.to)))
    .groupBy(siteTrafficDaily.date);
  for (const r of traffic) {
    const i = idx.get(r.date);
    if (i === undefined) continue;
    out.sessions[i] = r.sessions;
    out.engagedSessions[i] = r.engaged;
  }

  const enq = await db
    .select({ day: sql<string>`to_char(${enquiries.submittedAt} at time zone ${REPORT_TIME_ZONE}, 'YYYY-MM-DD')`, n: sql<number>`count(*)::int` })
    .from(enquiries)
    .where(and(eq(enquiries.isSpam, false), eq(enquiries.isTest, false), gte(enquiries.submittedAt, dubaiDayStart(range.from)), lt(enquiries.submittedAt, dubaiDayEnd(range.to))))
    .groupBy(sql`1`);
  for (const r of enq) {
    const i = idx.get(r.day);
    if (i !== undefined) out.enquiries[i] = r.n;
  }
  return out;
}
