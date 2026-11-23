import type { Platform, QualificationStatus } from "./types";

/** The marketing lead's target: US$200 per unique qualified contact. */
export const COST_PER_QUALIFIED_BENCHMARK_USD = 200;

/** Keys used to match site enquiries (utm_campaign, utm_content) to platform campaigns and creatives. */
export function matchKey(value: string | null | undefined): string | null {
  if (value == null) return null;
  const key = value.trim().toLowerCase();
  return key.length ? key : null;
}

/** Spend ÷ unique qualified contacts. Null when there are no qualified contacts (undefined cost). */
export function costPerQualified(spend: number, qualifiedContacts: number): number | null {
  if (!Number.isFinite(spend) || spend < 0) throw new RangeError("spend must be a non-negative number");
  if (!Number.isInteger(qualifiedContacts) || qualifiedContacts < 0) {
    throw new RangeError("qualifiedContacts must be a non-negative integer");
  }
  if (qualifiedContacts === 0) return null;
  return round2(spend / qualifiedContacts);
}

/**
 * Above the benchmark when the cost per qualified contact exceeds it, or when there is no qualified
 * contact yet and spend has already passed the benchmark (the cost can only be higher).
 */
export function isOverBenchmark(
  spend: number,
  qualifiedContacts: number,
  benchmark = COST_PER_QUALIFIED_BENCHMARK_USD,
): boolean {
  const cpq = costPerQualified(spend, qualifiedContacts);
  return cpq === null ? spend > benchmark : cpq > benchmark;
}

export function ctr(clicks: number, impressions: number): number | null {
  return impressions > 0 ? clicks / impressions : null;
}

export interface InsightRow {
  platform: Platform;
  campaignId: string;
  campaignName: string;
  /** Platform status, e.g. ACTIVE, PAUSED. */
  campaignStatus?: string | null;
  /** The utm_campaign value(s) that identify this campaign, e.g. an explicit tag, the campaign ID and its name. */
  utmCampaign: string | string[] | null;
  creativeId: string | null;
  creativeName?: string | null;
  /** The utm_content value(s) that identify this creative, e.g. an explicit tag and the creative ID. */
  utmContent: string | string[] | null;
  spend: number;
  impressions: number;
  clicks: number;
  videoViews?: number;
  conversions: number;
}

export interface EnquiryRow {
  contactId: string;
  utmCampaign: string | null;
  utmContent: string | null;
  status: QualificationStatus;
  isSpam: boolean;
}

/** Site sessions from web analytics (GA4), by the session's utm_campaign and utm_content. */
export interface TrafficInput {
  utmCampaign: string | null;
  utmContent: string | null;
  sessions: number;
}

export interface PerformanceMetrics {
  spend: number;
  impressions: number;
  clicks: number;
  videoViews: number;
  platformConversions: number;
  /** GA4 sessions matched to this row (0 when no analytics data is loaded). */
  sessions: number;
  enquiries: number;
  uniqueContacts: number;
  qualifiedContacts: number;
  costPerQualified: number | null;
  overBenchmark: boolean;
}

export interface CreativePerformance extends PerformanceMetrics {
  creativeId: string | null;
  creativeName: string;
  utmContent: string | null;
}

export interface CampaignPerformance extends PerformanceMetrics {
  key: string;
  platform: Platform;
  campaignId: string;
  campaignName: string;
  campaignStatus: string | null;
  utmCampaign: string | null;
  creatives: CreativePerformance[];
}

export interface PerformanceReport {
  benchmark: number;
  campaigns: CampaignPerformance[];
  /** Totals across matched campaigns. Contacts are counted once even if they came through several campaigns. */
  totals: PerformanceMetrics;
  /** Non-spam enquiries whose utm_campaign matched no synced campaign (organic, direct, untagged links). */
  unattributed: Pick<PerformanceMetrics, "enquiries" | "uniqueContacts" | "qualifiedContacts" | "sessions">;
  /** True when analytics traffic was supplied, so the sessions column means something. */
  hasTraffic: boolean;
  /** Totals per ad platform, each contact counted once per platform. */
  platforms: Partial<Record<Platform, PerformanceMetrics>>;
}

const UNMATCHED_CREATIVE = "__unmatched__";

interface Bucket {
  spend: number;
  impressions: number;
  clicks: number;
  videoViews: number;
  conversions: number;
  sessions: number;
  enquiries: number;
  contacts: Set<string>;
  qualified: Set<string>;
}

const emptyBucket = (): Bucket => ({
  spend: 0,
  impressions: 0,
  clicks: 0,
  videoViews: 0,
  conversions: 0,
  sessions: 0,
  enquiries: 0,
  contacts: new Set(),
  qualified: new Set(),
});

function addInsight(b: Bucket, row: InsightRow) {
  b.spend += row.spend;
  b.impressions += row.impressions;
  b.clicks += row.clicks;
  b.videoViews += row.videoViews ?? 0;
  b.conversions += row.conversions;
}

function addEnquiry(b: Bucket, e: EnquiryRow) {
  b.enquiries += 1;
  b.contacts.add(e.contactId);
  if (e.status === "qualified") b.qualified.add(e.contactId);
}

function finish(b: Bucket, benchmark: number): PerformanceMetrics {
  const spend = round2(b.spend);
  return {
    spend,
    impressions: b.impressions,
    clicks: b.clicks,
    videoViews: b.videoViews,
    platformConversions: b.conversions,
    sessions: b.sessions,
    enquiries: b.enquiries,
    uniqueContacts: b.contacts.size,
    qualifiedContacts: b.qualified.size,
    costPerQualified: costPerQualified(spend, b.qualified.size),
    overBenchmark: isOverBenchmark(spend, b.qualified.size, benchmark),
  };
}

/**
 * Join platform spend with site enquiries by campaign (utm_campaign) and creative (utm_content),
 * and compute cost per qualified enquiry = spend ÷ unique qualified contacts.
 * A contact is qualified for a row when any of its enquiries in that row is qualified.
 */
export function buildPerformanceReport(
  insights: InsightRow[],
  enquiries: EnquiryRow[],
  benchmark = COST_PER_QUALIFIED_BENCHMARK_USD,
  traffic: TrafficInput[] = [],
): PerformanceReport {
  type CampaignAcc = {
    meta: Omit<CampaignPerformance, keyof PerformanceMetrics | "creatives">;
    bucket: Bucket;
    creatives: Map<string, { name: string; creativeId: string | null; utmContent: string | null; bucket: Bucket }>;
    creativeByUtm: Map<string, string>;
  };
  const campaigns = new Map<string, CampaignAcc>();
  const campaignByUtm = new Map<string, string>();

  for (const row of insights) {
    const key = `${row.platform}:${row.campaignId}`;
    let acc = campaigns.get(key);
    if (!acc) {
      acc = {
        meta: {
          key,
          platform: row.platform,
          campaignId: row.campaignId,
          campaignName: row.campaignName,
          campaignStatus: row.campaignStatus ?? null,
          utmCampaign: firstKey(row.utmCampaign),
        },
        bucket: emptyBucket(),
        creatives: new Map(),
        creativeByUtm: new Map(),
      };
      campaigns.set(key, acc);
    }
    for (const utm of keysOf(row.utmCampaign)) if (!campaignByUtm.has(utm)) campaignByUtm.set(utm, key);
    addInsight(acc.bucket, row);
    const creativeKey = row.creativeId ?? UNMATCHED_CREATIVE;
    let creative = acc.creatives.get(creativeKey);
    if (!creative) {
      creative = {
        name: row.creativeName ?? row.creativeId ?? "(campaign level)",
        creativeId: row.creativeId,
        utmContent: firstKey(row.utmContent),
        bucket: emptyBucket(),
      };
      acc.creatives.set(creativeKey, creative);
    }
    for (const utm of keysOf(row.utmContent)) if (!acc.creativeByUtm.has(utm)) acc.creativeByUtm.set(utm, creativeKey);
    addInsight(creative.bucket, row);
  }

  const totals = emptyBucket();
  const unattributed = emptyBucket();
  const platformBuckets = new Map<Platform, Bucket>();
  const platformBucket = (p: Platform) => {
    let b = platformBuckets.get(p);
    if (!b) platformBuckets.set(p, (b = emptyBucket()));
    return b;
  };

  for (const e of enquiries) {
    if (e.isSpam) continue;
    const campaignKey = campaignByUtm.get(matchKey(e.utmCampaign) ?? "");
    const acc = campaignKey ? campaigns.get(campaignKey) : undefined;
    if (!acc) {
      addEnquiry(unattributed, e);
      continue;
    }
    addEnquiry(acc.bucket, e);
    addEnquiry(totals, e);
    addEnquiry(platformBucket(acc.meta.platform), e);
    const creativeKey = acc.creativeByUtm.get(matchKey(e.utmContent) ?? "") ?? UNMATCHED_CREATIVE;
    let creative = acc.creatives.get(creativeKey);
    if (!creative) {
      creative = { name: "(no matching creative)", creativeId: null, utmContent: null, bucket: emptyBucket() };
      acc.creatives.set(creativeKey, creative);
    }
    addEnquiry(creative.bucket, e);
  }

  for (const t of traffic) {
    const campaignKey = campaignByUtm.get(matchKey(t.utmCampaign) ?? "");
    const acc = campaignKey ? campaigns.get(campaignKey) : undefined;
    if (!acc) {
      unattributed.sessions += t.sessions;
      continue;
    }
    acc.bucket.sessions += t.sessions;
    totals.sessions += t.sessions;
    platformBucket(acc.meta.platform).sessions += t.sessions;
    const creativeKey = acc.creativeByUtm.get(matchKey(t.utmContent) ?? "") ?? UNMATCHED_CREATIVE;
    let creative = acc.creatives.get(creativeKey);
    if (!creative) {
      creative = { name: "(no matching creative)", creativeId: null, utmContent: null, bucket: emptyBucket() };
      acc.creatives.set(creativeKey, creative);
    }
    creative.bucket.sessions += t.sessions;
  }

  const campaignRows: CampaignPerformance[] = [...campaigns.values()].map((acc) => {
    const pb = platformBucket(acc.meta.platform);
    pb.spend += acc.bucket.spend;
    pb.impressions += acc.bucket.impressions;
    pb.clicks += acc.bucket.clicks;
    pb.videoViews += acc.bucket.videoViews;
    pb.conversions += acc.bucket.conversions;
    totals.spend += acc.bucket.spend;
    totals.impressions += acc.bucket.impressions;
    totals.clicks += acc.bucket.clicks;
    totals.videoViews += acc.bucket.videoViews;
    totals.conversions += acc.bucket.conversions;
    return {
      ...acc.meta,
      ...finish(acc.bucket, benchmark),
      creatives: [...acc.creatives.values()]
        .map((c) => ({
          creativeId: c.creativeId,
          creativeName: c.name,
          utmContent: c.utmContent,
          ...finish(c.bucket, benchmark),
        }))
        .sort((a, b) => b.spend - a.spend),
    };
  });
  campaignRows.sort((a, b) => b.spend - a.spend);

  const u = finish(unattributed, benchmark);
  return {
    benchmark,
    campaigns: campaignRows,
    totals: finish(totals, benchmark),
    unattributed: { enquiries: u.enquiries, uniqueContacts: u.uniqueContacts, qualifiedContacts: u.qualifiedContacts, sessions: u.sessions },
    hasTraffic: traffic.length > 0,
    platforms: Object.fromEntries([...platformBuckets].map(([p, b]) => [p, finish(b, benchmark)])),
  };
}

function keysOf(value: string | string[] | null): string[] {
  const list = Array.isArray(value) ? value : [value];
  return list.map(matchKey).filter((k): k is string => k !== null);
}

function firstKey(value: string | string[] | null): string | null {
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
