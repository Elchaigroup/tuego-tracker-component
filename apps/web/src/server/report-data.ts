import { and, asc, eq, exists, gte, lt, lte, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { PLATFORMS, type DateRange, type PerformanceMetrics, type PerformanceReport, type Platform } from "@tuego/core";
import type { Db } from "@/db/client";
import { adCampaigns, adCreatives, adInsightsDaily, enquiries, jobs, siteTrafficDaily } from "@/db/schema";
import { DEFAULT_BRAND, includesReportSource, type BrandId } from "@/lib/brands";
import { loadCavRegistrations, type CavRegistrations } from "./cav-registrations";
import { env } from "@/lib/env";
import { loadCampaignIndex, resolveCampaign } from "./campaigns";
import { loadDailySeries, loadDashboard, previousRange, type DashboardData, type DailySeries } from "./reporting";
import { loadReportingRecordFacts } from "./reporting-records";
import { dubaiDayEnd, dubaiDayStart } from "./report-calendar";

// Everything the exports (PDF report and Excel workbook) show, for one period and the period before it.
// Aggregates only: no names, emails, phone numbers or free text from enquiries, so an export can be shared.

/** Ratios derived from a row's totals. Null when the denominator is zero. */
export interface DerivedMetrics {
  ctr: number | null;
  cpc: number | null;
  cpm: number | null;
  costPerView: number | null;
  costPerEnquiry: number | null;
  costPerQualified: number | null;
  /** Enquiries ÷ clicks. */
  enquiryRate: number | null;
  /** Qualified contacts ÷ unique contacts. */
  qualificationRate: number | null;
}

const div = (a: number, b: number) => (b > 0 ? a / b : null);

export function derive(m: Pick<PerformanceMetrics, "spend" | "impressions" | "clicks" | "videoViews" | "enquiries" | "uniqueContacts" | "qualifiedContacts">): DerivedMetrics {
  return {
    ctr: div(m.clicks, m.impressions) ?? 0, // no impressions in the period: 0%, not a dash
    cpc: div(m.spend, m.clicks),
    cpm: m.impressions > 0 ? (m.spend / m.impressions) * 1000 : null,
    costPerView: div(m.spend, m.videoViews),
    costPerEnquiry: div(m.spend, m.enquiries),
    costPerQualified: div(m.spend, m.qualifiedContacts),
    enquiryRate: div(m.enquiries, m.clicks),
    qualificationRate: div(m.qualifiedContacts, m.uniqueContacts),
  };
}

/** Keep acquisition costs at platform level when several platforms contribute spend or enquiries. */
export function hasMixedOutcomeCosts(report: PerformanceReport): boolean {
  return Object.values(report.platforms).filter((metrics) => metrics.spend > 0 || metrics.enquiries > 0).length > 1;
}

/** One value of a breakdown dimension. `key` is the stored code (e.g. "hr_hiring"); renderers label it. */
export interface BreakdownRow {
  key: string;
  enquiries: number;
  uniqueContacts: number;
  qualifiedContacts: number;
}

export type BreakdownDimension =
  | "status"
  | "workflow"
  | "companySize"
  | "city"
  | "orgType"
  | "gpu"
  | "duration"
  | "decisionRole"
  | "workflowFit"
  | "source"
  | "campaign";

/** Dimensions only one form fills: TUEGO's walkthrough (workflow, size, city) or Center AI Vision's GPU capacity request (the rest). */
export const FORM_ONLY_DIMENSIONS: readonly BreakdownDimension[] = ["workflow", "companySize", "city", "orgType", "gpu", "duration"];

export interface ReportTotalsAllSources {
  /** All GA4 sessions in the period, any source. */
  sessions: number;
  engagedSessions: number;
  keyEvents: number;
  /** Non-spam, non-test enquiries from any source. */
  enquiries: number;
  uniqueContacts: number;
  qualifiedContacts: number;
  repeatContacts: number;
}

export interface ReportData {
  brand?: BrandId;
  registrations?: CavRegistrations | null;
  previousRegistrations?: CavRegistrations | null;
  metaWebsiteRegistrations?: Record<string, number | null>;
  clickDefinitionMismatch?: boolean;
  range: DateRange;
  previousRange: DateRange;
  generatedAt: string;
  /** Ad spend currency (when the platforms report one currency), else "AED" with `currencies` listing them. */
  currency: string;
  currencies: string[];
  hasSampleData: boolean;
  benchmark: number;

  /** Paid campaigns, matched enquiries and sessions, per campaign and creative. */
  report: PerformanceReport;
  previousReport: PerformanceReport;
  /** Every source, not only paid. */
  all: ReportTotalsAllSources;
  previousAll: ReportTotalsAllSources;
  /** NFC's buyer requests, with a contact and with the contact withheld; null when there were none. */
  buyerRequests?: DashboardData["buyerRequests"];
  previousBuyerRequests?: DashboardData["buyerRequests"];

  /** Platforms shown in the report: enabled ones and any with data. */
  platforms: Platform[];
  /** Last successful sync per source ("linkedin", "google_ads", "meta", "ga4"). */
  lastSync: Record<string, string | null>;

  /** Day by day totals, plus spend per platform. */
  daily: DailySeries;
  /** GA4 sessions by campaign, source and medium. */
  traffic: DashboardData["traffic"];

  /** Enquiry quality by dimension, every source. */
  breakdowns: Record<BreakdownDimension, BreakdownRow[]>;

  /** Raw rows, for the Excel workbook. */
  rawAds: {
    date: string;
    platform: Platform;
    campaignId: string;
    campaignName: string;
    campaignStatus: string | null;
    creativeId: string;
    creativeName: string | null;
    spend: number;
    currency: string;
    impressions: number;
    clicks: number;
    videoViews: number;
    conversions: number;
  }[];
  rawTraffic: {
    date: string;
    utmCampaign: string;
    utmSource: string;
    utmMedium: string;
    utmContent: string;
    sessions: number;
    engagedSessions: number;
    totalUsers: number;
    keyEvents: number;
  }[];
}

export async function loadReportData(db: Db, range: DateRange, brand: BrandId = DEFAULT_BRAND): Promise<ReportData> {
  const prev = previousRange(range);
  const [data, before, daily, lastSyncRows, rawAds, rawTraffic, enquiryRows, prevEnquiryRows, index] = await Promise.all([
    loadDashboard(db, range, { brand }),
    loadDashboard(db, prev, { brand }),
    loadDailySeries(db, range, brand),
    db
      .select({ src: sql<string>`coalesce(${jobs.params}->>'platform', ${jobs.params}->>'source')`, at: sql<string | null>`max(${jobs.finishedAt})` })
      .from(jobs)
      .where(eq(jobs.status, "succeeded"))
      .groupBy(sql`1`),
    db
      .select({
        date: adInsightsDaily.date,
        platform: adInsightsDaily.platform,
        campaignId: adInsightsDaily.campaignId,
        campaignName: adCampaigns.name,
        campaignStatus: adCampaigns.status,
        creativeId: adInsightsDaily.creativeId,
        creativeName: adCreatives.name,
        spend: adInsightsDaily.spend,
        currency: adInsightsDaily.currency,
        impressions: adInsightsDaily.impressions,
        clicks: adInsightsDaily.clicks,
        videoViews: adInsightsDaily.videoViews,
        conversions: adInsightsDaily.conversions,
        metaWebsiteRegistrations: adInsightsDaily.metaWebsiteRegistrations,
      })
      .from(adInsightsDaily)
      .leftJoin(adCampaigns, and(eq(adCampaigns.platform, adInsightsDaily.platform), eq(adCampaigns.id, adInsightsDaily.campaignId)))
      .leftJoin(adCreatives, and(eq(adCreatives.platform, adInsightsDaily.platform), eq(adCreatives.id, adInsightsDaily.creativeId)))
      .where(and(gte(adInsightsDaily.date, range.from), lte(adInsightsDaily.date, range.to)))
      .orderBy(asc(adInsightsDaily.date), asc(adInsightsDaily.platform), asc(adInsightsDaily.campaignId)),
    db
      .select()
      .from(siteTrafficDaily)
      .where(and(gte(siteTrafficDaily.date, range.from), lte(siteTrafficDaily.date, range.to)))
      .orderBy(asc(siteTrafficDaily.date)),
    enquiryFacts(db, range),
    enquiryFacts(db, prev),
    loadCampaignIndex(db, brand),
  ]);

  const [registrations, previousRegistrations] = brand === "cav"
    ? await Promise.all([loadCavRegistrations(range, index), loadCavRegistrations(prev, index)])
    : [null, null];
  const metaWebsiteRegistrations: Record<string, number | null> = {};
  if (brand === "cav") {
    for (const row of rawAds.filter((r) => r.platform === "meta")) {
      const key = "meta:" + row.campaignId;
      const previous = metaWebsiteRegistrations[key];
      metaWebsiteRegistrations[key] = previous === null || row.metaWebsiteRegistrations === null
        ? null
        : (previous ?? 0) + row.metaWebsiteRegistrations;
    }
  }

  const currency = data.currencies.length === 1 ? data.currencies[0]! : "AED";
  const platforms = PLATFORMS.filter((p) => includesReportSource(brand, p) && (env.platformEnabled(p) || data.report.platforms[p]));
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

  const totalsAll = (d: DashboardData, rows: EnquiryFact[]): ReportTotalsAllSources => {
    const real = rows.filter((r) => !r.isSpam);
    return {
      sessions: sum(d.traffic.map((t) => t.sessions)),
      engagedSessions: sum(d.traffic.map((t) => t.engagedSessions)),
      keyEvents: sum(d.traffic.map((t) => t.keyEvents)),
      enquiries: real.length,
      uniqueContacts: contactsOf(real).size,
      qualifiedContacts: contactsOf(real.filter((r) => r.status === "qualified")).size,
      repeatContacts: contactsOf(real.filter((r) => r.repeatContact)).size,
    };
  };

  const real = enquiryRows.filter((r) => !r.isSpam);
  // A null key leaves the row out: TUEGO's walkthrough breakdowns (city, size, workflow) skip GPU capacity requests.
  const breakdown = (keyOf: (r: EnquiryFact) => string | null): BreakdownRow[] => {
    const groups = new Map<string, EnquiryFact[]>();
    for (const r of real) {
      const k = keyOf(r);
      if (k === null) continue;
      groups.set(k, [...(groups.get(k) ?? []), r]);
    }
    return [...groups]
      .map(([key, rows]) => ({
        key,
        enquiries: rows.length,
        uniqueContacts: contactsOf(rows).size,
        qualifiedContacts: contactsOf(rows.filter((r) => r.status === "qualified")).size,
      }))
      .sort((a, b) => b.enquiries - a.enquiries || a.key.localeCompare(b.key));
  };

  const lastSync: Record<string, string | null> = {};
  for (const r of lastSyncRows) if (r.src && includesReportSource(brand, r.src)) lastSync[r.src] = r.at;

  return {
    brand,
    registrations,
    previousRegistrations,
    metaWebsiteRegistrations,
    clickDefinitionMismatch: brand === "cav" && data.report.campaigns.some((c) => c.platform === "meta" && (c.outboundClicks ?? 0) > c.clicks),
    range,
    previousRange: prev,
    generatedAt: new Date().toISOString(),
    currency,
    currencies: data.currencies,
    hasSampleData: data.hasSampleData,
    benchmark: data.report.benchmark,
    report: data.report,
    previousReport: before.report,
    all: totalsAll(data, enquiryRows),
    previousAll: totalsAll(before, prevEnquiryRows),
    buyerRequests: data.buyerRequests,
    previousBuyerRequests: before.buyerRequests,
    platforms,
    lastSync,
    daily,
    traffic: data.traffic,
    breakdowns: {
      status: breakdown((r) => r.status),
      workflow: breakdown((r) => r.workflow),
      companySize: breakdown((r) => r.companySize),
      city: breakdown((r) => r.city),
      orgType: breakdown((r) => r.orgType),
      gpu: breakdown((r) => r.gpu),
      duration: breakdown((r) => r.duration),
      decisionRole: breakdown((r) => r.decisionRole),
      workflowFit: breakdown((r) => r.workflowFit),
      source: breakdown((r) => (r.utmSource?.trim() || "(direct)").toLowerCase()),
      campaign: breakdown((r) => resolveCampaign(index, r)?.name ?? (r.utmCampaign ? `(unmatched) ${r.utmCampaign}` : "(no campaign tag)")),
    },
    rawAds: rawAds.filter((r) => includesReportSource(brand, r.platform)).map(({ metaWebsiteRegistrations: _registrations, ...r }) => ({
      ...r,
      campaignName: r.campaignName ?? r.campaignId,
      spend: Number(r.spend),
      conversions: Number(r.conversions),
    })),
    rawTraffic: rawTraffic.map((r) => ({
      date: r.date,
      utmCampaign: r.utmCampaign,
      utmSource: r.utmSource,
      utmMedium: r.utmMedium,
      utmContent: r.utmContent,
      sessions: r.sessions,
      engagedSessions: r.engagedSessions,
      totalUsers: r.totalUsers,
      keyEvents: Number(r.keyEvents),
    })),
  };
}

type StoredEnquiryFact = Awaited<ReturnType<typeof storedEnquiryFacts>>[number];
/** An enquiry, or a buyer-request record: no contact and no review, so never in a contact set or a review breakdown. */
type EnquiryFact = Omit<StoredEnquiryFact, "contactId" | "status" | "decisionRole" | "workflowFit"> & {
  contactId: string | null;
  status: StoredEnquiryFact["status"] | null;
  decisionRole: StoredEnquiryFact["decisionRole"] | null;
  workflowFit: StoredEnquiryFact["workflowFit"] | null;
};

/** Distinct contacts; buyer-request records have none. */
function contactsOf(rows: EnquiryFact[]): Set<string> {
  return new Set(rows.flatMap((r) => (r.contactId === null ? [] : [r.contactId])));
}

/** Enquiries, then buyer-request records, for counting. Test records are excluded. */
async function enquiryFacts(db: Db, range: DateRange): Promise<EnquiryFact[]> {
  const [stored, records] = await Promise.all([storedEnquiryFacts(db, range), loadReportingRecordFacts(db, range)]);
  const none = { workflow: null, companySize: null, city: null, orgType: null, gpu: null, duration: null } as const;
  return [
    ...stored,
    ...records.map((r) => ({
      ...none,
      contactId: null,
      status: null,
      decisionRole: null,
      workflowFit: null,
      utmSource: r.utmSource,
      utmMedium: r.utmMedium,
      utmCampaign: r.utmCampaign,
      utmContent: r.utmContent,
      repeatContact: false,
      isSpam: false,
    })),
  ];
}

/** Enquiry attributes for counting. Deliberately no name, email, phone, company or free text. Test records are excluded. */
function storedEnquiryFacts(db: Db, range: DateRange) {
  // The stored repeat flag belongs to the original ingest receipt. Reports use the current test classification.
  const previous = alias(enquiries, "previous_enquiry");
  const previousRealEnquiry = db.select({ id: previous.id }).from(previous).where(and(
    eq(previous.contactId, enquiries.contactId),
    eq(previous.isTest, false),
    eq(previous.isSpam, false),
    sql`(${previous.receivedAt}, ${previous.id}) < (${enquiries.receivedAt}, ${enquiries.id})`,
  ));
  return db
    .select({
      contactId: enquiries.contactId,
      status: enquiries.status,
      workflow: enquiries.workflow,
      companySize: enquiries.companySize,
      city: enquiries.city,
      // GPU capacity request (Center AI Vision): organisation type, GPU model and duration only; never the notes.
      orgType: sql<string | null>`${enquiries.details}->>'org_type'`,
      gpu: sql<string | null>`${enquiries.details}->>'gpu'`,
      duration: sql<string | null>`${enquiries.details}->>'duration'`,
      decisionRole: enquiries.decisionRole,
      workflowFit: enquiries.workflowFit,
      utmSource: enquiries.utmSource,
      utmMedium: enquiries.utmMedium,
      utmCampaign: enquiries.utmCampaign,
      utmContent: enquiries.utmContent,
      repeatContact: sql<boolean>`${exists(previousRealEnquiry)}`,
      isSpam: enquiries.isSpam,
    })
    .from(enquiries)
    .where(and(eq(enquiries.isTest, false), gte(enquiries.submittedAt, dubaiDayStart(range.from)), lt(enquiries.submittedAt, dubaiDayEnd(range.to))));
}
