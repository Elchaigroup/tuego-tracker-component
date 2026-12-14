import { and, eq, gte, lt, lte, sql } from "drizzle-orm";
import { buildPerformanceReport, isoDate, type DateRange, type InsightRow, type PerformanceReport, type Platform } from "@tuego/core";
import type { Db } from "@/db/client";
import { adCampaigns, adCreatives, adInsightsDaily, enquiries, siteTrafficDaily } from "@/db/schema";
import { DEFAULT_BRAND, includesReportSource, reportCampaignAliases, type BrandId } from "@/lib/brands";
import { loadCreativeTags } from "./campaigns";
import { dubaiDate, dubaiDayEnd, dubaiDayStart, REPORT_TIME_ZONE } from "./report-calendar";

export interface DashboardData {
  range: DateRange;
  report: PerformanceReport;
  currencies: string[];
  hasSampleData: boolean;
  allEnquiries: number;
  /** GA4 sessions by campaign, source and medium. */
  traffic: { utmCampaign: string | null; utmSource: string | null; utmMedium: string | null; sessions: number; engagedSessions: number; totalUsers: number; keyEvents: number }[];
}

const compact = (...values: (string | null | undefined)[]) => values.filter((v): v is string => Boolean(v));
const noDelivery = { metadataOnly: true, spend: 0, impressions: 0, clicks: 0, videoViews: 0, conversions: 0 };

/** Join enquiries by paid source and UTM tags. Provider date buckets keep the source timezone. */
export async function loadDashboard(db: Db, range: DateRange, { includeUndeliveredAds = false, brand: requestedBrand }: { includeUndeliveredAds?: boolean; brand?: BrandId } = {}): Promise<DashboardData> {
  const brand = requestedBrand ?? DEFAULT_BRAND;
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
      campaignStartedAt: adCampaigns.startedAt,
      campaignFirstSeenAt: adCampaigns.firstSeenAt,
      creativeStartedAt: adCreatives.startedAt,
      creativeFirstSeenAt: adCreatives.firstSeenAt,
    })
    .from(adInsightsDaily)
    .leftJoin(adCampaigns, and(eq(adCampaigns.platform, adInsightsDaily.platform), eq(adCampaigns.id, adInsightsDaily.campaignId)))
    .leftJoin(adCreatives, and(eq(adCreatives.platform, adInsightsDaily.platform), eq(adCreatives.id, adInsightsDaily.creativeId)))
    .where(and(gte(adInsightsDaily.date, range.from), lte(adInsightsDaily.date, range.to)));

  const insightRows = allInsights.filter((row) => includesReportSource(brand, row.platform));
  const [span, creativeTags] = await Promise.all([deliverySpans(db), loadCreativeTags(db, requestedBrand)]);
  const datesOf = (platform: string, campaignId: string, creativeId: string | null, startedAt: string | null | undefined, firstSeenAt: string | null | undefined) => {
    const s = span.get(`${platform}:${campaignId}:${creativeId ?? ""}`);
    return { startedAt: startedAt ?? null, firstSeenAt: firstSeenAt ?? null, firstDelivery: s?.first ?? null, lastDelivery: s?.last ?? null };
  };
  const insights: InsightRow[] = insightRows.map((r) => ({
    campaignDates: datesOf(r.platform, r.campaignId, null, r.campaignStartedAt, r.campaignFirstSeenAt),
    creativeDates: r.creativeId ? datesOf(r.platform, r.campaignId, r.creativeId, r.creativeStartedAt, r.creativeFirstSeenAt) : undefined,
    platform: r.platform,
    campaignId: r.campaignId,
    campaignName: r.campaignName ?? r.campaignId,
    campaignStatus: r.campaignStatus,
    // Use configured tags, tags read from ads, and literal platform IDs.
    utmCampaign: compact(r.campaignUtm, ...(r.campaignDetected ?? []), ...reportCampaignAliases(brand, r.platform, r.campaignId), r.campaignId),
    creativeId: r.creativeId || null,
    creativeName: r.creativeName ?? (r.creativeId || null),
    utmContent: r.creativeId ? creativeTags(r.platform, r.campaignId, r.creativeId, r.creativeUtm, r.creativeDetected) : null,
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
  const [allCampaigns, ads] = await Promise.all([
    db.select().from(adCampaigns),
    db.select().from(adCreatives).orderBy(adCreatives.name, adCreatives.id),
  ]);
  const adsByCampaign = new Map<string, (typeof adCreatives.$inferSelect)[]>();
  for (const ad of ads) {
    const key = `${ad.platform}:${ad.campaignId}`;
    const own = adsByCampaign.get(key);
    if (own) own.push(ad);
    else adsByCampaign.set(key, [ad]);
  }
  const deliveredAds = new Set(insights.filter((i) => i.creativeId).map((i) => `${i.platform}:${i.campaignId}:${i.creativeId}`));
  for (const c of allCampaigns) {
    if (!includesReportSource(brand, c.platform)) continue;
    const key = `${c.platform}:${c.id}`;
    const campaign = {
      platform: c.platform,
      campaignId: c.id,
      campaignName: c.name,
      campaignStatus: c.status,
      utmCampaign: compact(c.utmCampaign, ...(c.detectedUtmCampaign ?? []), ...reportCampaignAliases(brand, c.platform, c.id), c.id),
      campaignDates: datesOf(c.platform, c.id, null, c.startedAt, c.firstSeenAt),
    };
    // Deleted on the platform and no delivery in this period: nothing to show. With delivery, it still appears (closed).
    if (c.status === "REMOVED" && !withData.has(key)) continue;
    const ads = adsByCampaign.get(key) ?? [];
    for (const ad of ads) {
      if (deliveredAds.has(`${key}:${ad.id}`)) continue;
      if (ad.status === "REMOVED") continue;
      insights.push({
        ...campaign,
        ...noDelivery,
        creativeId: ad.id,
        creativeName: ad.name ?? ad.id,
        preview: ad.preview,
        creativeStatus: ad.status,
        creativeDates: datesOf(c.platform, c.id, ad.id, ad.startedAt, ad.firstSeenAt),
        utmContent: creativeTags(ad.platform, c.id, ad.id, ad.utmContent, ad.detectedUtmContent),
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

  const report = buildPerformanceReport(insights, enquiryRows, undefined, trafficRows);
  if (!includeUndeliveredAds) {
    for (const campaign of report.campaigns) {
      campaign.creatives = campaign.creatives.filter((ad) =>
        !ad.creativeId || deliveredAds.has(`${campaign.key}:${ad.creativeId}`) || ad.enquiries > 0 || ad.measuredSessions != null,
      );
    }
  }
  return {
    range,
    traffic: [...grouped.values()].sort((a, b) => b.sessions - a.sessions),
    report,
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

/**
 * First and last day with spend or impressions, all time, per ad and per campaign (key "platform:campaign:ad", and
 * "platform:campaign:" for the campaign as a whole).
 */
async function deliverySpans(db: Db): Promise<Map<string, { first: string; last: string }>> {
  const rows = await db
    .select({
      platform: adInsightsDaily.platform,
      campaignId: adInsightsDaily.campaignId,
      creativeId: adInsightsDaily.creativeId,
      first: sql<string>`min(${adInsightsDaily.date})::text`,
      last: sql<string>`max(${adInsightsDaily.date})::text`,
    })
    .from(adInsightsDaily)
    .where(sql`${adInsightsDaily.spend} > 0 or ${adInsightsDaily.impressions} > 0`)
    .groupBy(adInsightsDaily.platform, adInsightsDaily.campaignId, adInsightsDaily.creativeId);
  const out = new Map<string, { first: string; last: string }>();
  for (const r of rows) {
    // The ad's own span (campaign-level rows have no ad ID and only feed the campaign's).
    if (r.creativeId) out.set(`${r.platform}:${r.campaignId}:${r.creativeId}`, { first: r.first, last: r.last });
    const k = `${r.platform}:${r.campaignId}:`;
    const c = out.get(k);
    if (!c) out.set(k, { first: r.first, last: r.last });
    else {
      if (r.first < c.first) c.first = r.first;
      if (r.last > c.last) c.last = r.last;
    }
  }
  return out;
}


const shiftDay = (d: string, n: number) => isoDate(new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000));

/** The brand's launch day: its first day with ad spend or impressions. Null before any ad has run. */
export async function launchDay(db: Db): Promise<string | null> {
  const [row] = await db
    .select({ day: sql<string | null>`min(${adInsightsDaily.date})` })
    .from(adInsightsDaily)
    .where(and(eq(adInsightsDaily.isSample, false), sql`(${adInsightsDaily.spend} > 0 or ${adInsightsDaily.impressions} > 0)`));
  return row?.day ? String(row.day).slice(0, 10) : null;
}

/** What the change badges compare: growth since launch, the same for every brand. */
export interface ChangeWindows {
  /** From the launch day to the end of the chosen period: the total to date. */
  current: DateRange;
  /** The launch day alone: what the growth is measured from. */
  previous: DateRange;
  launch: string;
}

/**
 * Growth since launch, the same for every brand and every company added later: each badge compares the total from the
 * brand's launch day (its first day with ads) to the end of the chosen period with the launch day's own figure. The
 * cards themselves keep the chosen period's totals. `reason` says why there is nothing to compare.
 */
export function growthWindows(range: DateRange, launch: string | null): ChangeWindows | { reason: "no_ads_yet" | "before_launch"; launch: string | null } {
  if (!launch) return { reason: "no_ads_yet", launch: null };
  if (range.to < launch) return { reason: "before_launch", launch };
  return { current: { from: launch, to: range.to }, previous: { from: launch, to: launch }, launch };
}

/** Figures read from the ad platforms, each with the column that says it was recorded on a day. */
const AD_FIGURES = {
  spend: sql`${adInsightsDaily.spend} > 0 or ${adInsightsDaily.impressions} > 0`,
  impressions: sql`${adInsightsDaily.impressions} > 0`,
  clicks: sql`${adInsightsDaily.clicks} > 0`,
  videoViews: sql`${adInsightsDaily.videoViews} > 0`,
  platformConversions: sql`${adInsightsDaily.conversions} > 0`,
  outboundClicks: sql`${adInsightsDaily.outboundClicks} > 0`,
  landingPageViews: sql`${adInsightsDaily.landingPageViews} > 0`,
} as const;
type AdFigure = keyof typeof AD_FIGURES;
/** Figures from enquiries and site visits, which start when the first enquiry or visit arrives. */
const ENQUIRY_FIGURES = ["enquiries", "uniqueContacts", "qualifiedContacts", "walkthroughsHeld", "costPerQualified"] as const;
const SESSION_FIGURES = ["sessions", "measuredSessions"] as const;
/** "allEnquiries" (every source, as on the Overview) starts with the first enquiry of any kind. */
export type Figure = AdFigure | (typeof ENQUIRY_FIGURES)[number] | (typeof SESSION_FIGURES)[number] | "allEnquiries";

/** Each ad figure's first recorded day, per platform. */
async function firstDays(db: Db): Promise<Partial<Record<Platform, Partial<Record<AdFigure, string>>>>> {
  const cols = Object.fromEntries(
    Object.entries(AD_FIGURES).map(([k, cond]) => [k, sql<string | null>`min(${adInsightsDaily.date}) filter (where ${cond})`]),
  ) as Record<AdFigure, ReturnType<typeof sql<string | null>>>;
  const rows = await db
    .select({ platform: adInsightsDaily.platform, ...cols })
    .from(adInsightsDaily)
    .where(eq(adInsightsDaily.isSample, false))
    .groupBy(adInsightsDaily.platform);
  const out: Partial<Record<Platform, Partial<Record<AdFigure, string>>>> = {};
  for (const r of rows as unknown as ({ platform: Platform } & Record<AdFigure, string | null>)[]) {
    const days: Partial<Record<AdFigure, string>> = {};
    for (const k of Object.keys(AD_FIGURES) as AdFigure[]) if (r[k]) days[k] = String(r[k]).slice(0, 10);
    out[r.platform] = days;
  }
  return out;
}

/**
 * The figures each change badge compares: growth since launch, measured from the first day each figure was recorded
 * (the brand's first day of ads; for enquiries the first enquiry; for site visits the first visit; per platform for ad
 * figures), so a figure tracked later than launch still shows its growth. `startOf` names that day for the tooltip.
 */
export async function changeBasis(db: Db, brand: BrandId, range: DateRange) {
  const w = growthWindows(range, await launchDay(db));
  if ("reason" in w) return { windows: null, why: w, now: null, then: null, startOf: () => null } as const;
  const [now, first, series] = await Promise.all([loadDashboard(db, w.current, { brand }), firstDays(db), loadDailySeries(db, w.current, brand)]);
  const firstSeriesDay = (values: number[]) => series.dates.find((_, i) => values[i]! > 0) ?? w.launch;
  const enquiryStart = firstSeriesDay(series.enquiries);
  const sessionStart = firstSeriesDay(series.sessions);
  const totalStart = (f: AdFigure) => {
    const days = Object.values(first).map((d) => d?.[f]).filter((d): d is string => !!d && d <= range.to);
    return days.length ? days.sort()[0]! : w.launch;
  };
  const byDay = new Map<string, Promise<DashboardData>>();
  const load = (d: string) => {
    if (!byDay.has(d)) byDay.set(d, loadDashboard(db, { from: d, to: d }, { brand }));
    return byDay.get(d)!;
  };
  const value = (d: DashboardData, f: string) => (d.report.totals as unknown as Record<string, number | null | undefined>)[f] ?? null;

  // Figures counted from enquiries and site visits matched to campaigns can start later than the first enquiry or visit:
  // walk forward from it to the first day the figure itself is above zero (only for a figure with something to find).
  const laterStart: Partial<Record<Figure, string>> = {};
  for (const f of [...ENQUIRY_FIGURES, "measuredSessions"] as const) {
    let d = f === "measuredSessions" ? sessionStart : enquiryStart;
    const total = value(now, f);
    if (!total || total <= 0) continue;
    for (let i = 0; i < 62 && d <= range.to; i++, d = shiftDay(d, 1)) {
      if ((value(await load(d), f) ?? 0) > 0) {
        laterStart[f] = d;
        break;
      }
    }
  }

  /** The first recorded day of a figure, overall or for one platform; never after the end of the period. */
  const startOf = (f: Figure, platform?: Platform): string => {
    let day: string;
    if (f in AD_FIGURES) day = (platform ? first[platform]?.[f as AdFigure] : undefined) ?? totalStart(f as AdFigure);
    else if (f === "allEnquiries") day = enquiryStart;
    else if (f === "sessions") day = sessionStart;
    else day = laterStart[f] ?? ((ENQUIRY_FIGURES as readonly string[]).includes(f) ? enquiryStart : sessionStart);
    return day > range.to ? w.launch : day;
  };

  // Each figure taken from its own first day's dashboard.
  const days = new Set<string>([w.launch, enquiryStart, sessionStart, ...Object.values(laterStart)]);
  for (const f of Object.keys(AD_FIGURES) as AdFigure[]) {
    days.add(startOf(f));
    for (const p of Object.keys(first) as Platform[]) days.add(startOf(f, p));
  }
  const loaded = new Map<string, DashboardData>(await Promise.all([...days].map(async (d) => [d, await load(d)] as const)));
  const at = (d: string) => loaded.get(d)!;
  const base = at(w.launch);
  const report = structuredClone(base.report);
  const totals = report.totals as unknown as Record<string, number | null | undefined>;
  for (const f of [...(Object.keys(AD_FIGURES) as AdFigure[]), ...ENQUIRY_FIGURES, ...SESSION_FIGURES]) {
    totals[f] = (at(startOf(f)).report.totals as unknown as Record<string, number | null | undefined>)[f];
  }
  for (const p of Object.keys(now.report.platforms) as Platform[]) {
    const row = (report.platforms[p] ??= structuredClone(now.report.platforms[p]!)) as unknown as Record<string, number | null | undefined>;
    for (const f of [...(Object.keys(AD_FIGURES) as AdFigure[]), ...ENQUIRY_FIGURES, ...SESSION_FIGURES]) {
      row[f] = (at(startOf(f, p)).report.platforms[p] as unknown as Record<string, number | null | undefined> | undefined)?.[f] ?? 0;
    }
  }
  report.unattributed = at(enquiryStart).report.unattributed;
  const then: DashboardData = {
    ...base,
    report: { ...report, hasTraffic: at(sessionStart).report.hasTraffic },
    allEnquiries: at(enquiryStart).allEnquiries,
    traffic: at(sessionStart).traffic,
  };
  return { windows: w, why: null, now, then, startOf } as const;
}
