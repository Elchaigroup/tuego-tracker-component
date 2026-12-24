import type { AdPreview, Platform, QualificationStatus } from "./types";

/** Historical value displayed by the tracker, in AED. */
const HISTORICAL_TRACKER_REFERENCE_AED = 200;

/** Every amount in the tracker is in AED. */
export const REPORTING_CURRENCY = "AED";
/** The dirham is pegged to the US dollar at this fixed rate, so USD spend converts exactly. */
export const AED_PER_USD = 3.6725;

/** Spend in AED: USD is converted at the peg; AED, and any other currency, is returned unchanged with its code. */
export function toAed(amount: number, currency: string | null | undefined): { amount: number; currency: string } {
  const c = (currency ?? REPORTING_CURRENCY).toUpperCase();
  if (c === "USD") return { amount: Math.round(amount * AED_PER_USD * 100) / 100, currency: REPORTING_CURRENCY };
  return { amount, currency: c };
}

/** Legacy default for the standalone benchmark component. */
export const COST_PER_QUALIFIED_BENCHMARK_USD = 200;

/** Keys used to match site enquiries (utm_campaign, utm_content) to platform campaigns and creatives. */
export function matchKey(value: string | null | undefined): string | null {
  if (value == null) return null;
  const key = value.trim().toLowerCase();
  return key.length ? key : null;
}

const paidSources: Record<Platform, readonly string[]> = {
  meta: ["meta", "facebook", "instagram", "fb", "ig"],
  linkedin: ["linkedin"],
  google_ads: ["google", "google_ads", "googleads", "youtube"],
  microsoft_ads: ["bing", "microsoft", "microsoft_ads", "microsoftads", "msads"],
  tiktok: ["tiktok", "tik_tok", "tt"],
};
const paidMedia = new Set(["paid", "paid_social", "paid-social", "paidsocial", "cpc", "ppc", "paid_search", "paid_video", "video"]);

export function platformCampaignKey(platform: Platform, tag: string) {
  return platform + ":" + tag;
}

export function paidCampaignKey(source: string | null | undefined, medium: string | null | undefined, campaign: string | null | undefined) {
  const sourceKey = matchKey(source);
  const campaignKey = matchKey(campaign);
  if (!sourceKey || !campaignKey || !paidMedia.has(matchKey(medium) ?? "")) return null;
  const platform = (Object.keys(paidSources) as Platform[]).find((key) => paidSources[key].includes(sourceKey));
  return platform ? platformCampaignKey(platform, campaignKey) : null;
}

export function indexAttribution<T>(index: Map<string, T | null>, key: string, owner: T, same = Object.is) {
  if (!index.has(key)) index.set(key, owner);
  else {
    const existing = index.get(key);
    if (existing != null && !same(existing, owner)) index.set(key, null);
  }
}

export type PaidCampaignIndex<T> = Map<string, T | null>;

export function indexPaidCampaign<T>(
  index: PaidCampaignIndex<T>,
  platform: Platform,
  campaignTags: string | string[] | null,
  creativeTags: string | string[] | null,
  owner: T,
) {
  const creatives = keysOf(creativeTags);
  for (const campaign of keysOf(campaignTags)) {
    const key = platformCampaignKey(platform, campaign);
    indexAttribution(index, key, owner);
    for (const creative of creatives) {
      indexAttribution(index, JSON.stringify([key, creative]), owner);
    }
  }
}

export function resolvePaidCampaign<T>(
  index: PaidCampaignIndex<T>,
  tag: { utmSource?: string | null; utmMedium?: string | null; utmCampaign?: string | null; utmContent?: string | null },
): T | null {
  const key = paidCampaignKey(tag.utmSource, tag.utmMedium, tag.utmCampaign);
  if (!key) return null;
  const campaign = index.get(key);
  if (campaign != null) return campaign;
  const creative = matchKey(tag.utmContent);
  return creative ? index.get(JSON.stringify([key, creative])) ?? null : null;
}

/**
 * Adds a count that some rows may not report. A row without the value is skipped, so one missing day never blanks
 * the total; the total is null only when no row reported the value at all (the platform doesn't report it).
 */
export function addObservedCount(total: number | null | undefined, value: number | null | undefined): number | null {
  if (value == null) return total ?? null;
  return (total ?? 0) + value;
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
  /** Synced campaign/ad metadata without an insight in the reporting window. */
  metadataOnly?: boolean;
  outboundClicks?: number | null;
  landingPageViews?: number | null;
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
  /** Thumbnail and links to see the ad, when the platform gave them. */
  preview?: AdPreview | null;
  /** The ad's own status on the platform; null for campaign-level rows. */
  creativeStatus?: string | null;
  /** Dates for at-a-glance checks: when the platform says it started or was published, when a sync first saw it, and its first and last day with delivery (all time). */
  campaignDates?: AdDates;
  creativeDates?: AdDates;
  spend: number;
  impressions: number;
  clicks: number;
  videoViews?: number;
  conversions: number;
}

export interface EnquiryRow {
  utmSource?: string | null;
  utmMedium?: string | null;
  walkthroughHeld?: boolean;
  /** Null for a record that came with its contact withheld (NFC's buyer-request record): an enquiry, never a contact. */
  contactId: string | null;
  utmCampaign: string | null;
  utmContent: string | null;
  status: QualificationStatus;
  isSpam: boolean;
}

/** Site sessions from web analytics (GA4), by the session's utm_campaign and utm_content. */
export interface TrafficInput {
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign: string | null;
  utmContent: string | null;
  sessions: number;
}

export interface PerformanceMetrics {
  outboundClicks?: number | null;
  landingPageViews?: number | null;
  measuredSessions?: number | null;
  walkthroughsHeld?: number;
  spend: number;
  impressions: number;
  clicks: number;
  videoViews: number;
  platformConversions: number;
  /** GA4 sessions matched to this row (0 when no analytics data is loaded). */
  sessions: number;
  enquiries: number;
  /** Of `enquiries`, those that came with no contact (NFC's buyer-request records). */
  contactWithheld?: number;
  uniqueContacts: number;
  qualifiedContacts: number;
  costPerQualified: number | null;
  overBenchmark: boolean;
}

/** When a campaign or ad started, was first seen and delivered. ISO timestamps for startedAt/firstSeenAt, YYYY-MM-DD for delivery days. */
export interface AdDates {
  /** Published, created or scheduled start on the platform, when the platform gives it. */
  startedAt?: string | null;
  /** When the tracker's sync first saw it. */
  firstSeenAt?: string | null;
  /** First day with spend or impressions, all time. */
  firstDelivery?: string | null;
  /** Last day with spend or impressions, all time. */
  lastDelivery?: string | null;
}

export interface CreativePerformance extends PerformanceMetrics {
  creativeId: string | null;
  creativeName: string;
  utmContent: string | null;
  preview?: AdPreview | null;
  /** The ad's own status on the platform (ACTIVE, PAUSED, REMOVED, …); null for campaign-level rows. */
  status?: string | null;
  dates?: AdDates | null;
}

export interface CampaignPerformance extends PerformanceMetrics {
  key: string;
  platform: Platform;
  campaignId: string;
  campaignName: string;
  campaignStatus: string | null;
  utmCampaign: string | null;
  dates?: AdDates | null;
  creatives: CreativePerformance[];
}

export interface PerformanceReport {
  benchmark: number;
  campaigns: CampaignPerformance[];
  /** Totals across matched campaigns. Contacts are counted once even if they came through several campaigns. */
  totals: PerformanceMetrics;
  /** Non-spam enquiries whose utm_campaign matched no synced campaign (organic, direct, untagged links). */
  unattributed: Pick<PerformanceMetrics, "enquiries" | "contactWithheld" | "uniqueContacts" | "qualifiedContacts" | "sessions" | "walkthroughsHeld">;
  /** True when analytics traffic was supplied, so the sessions column means something. */
  hasTraffic: boolean;
  /** Totals per ad platform, each contact counted once per platform. */
  platforms: Partial<Record<Platform, PerformanceMetrics>>;
}

const UNMATCHED_CREATIVE = "__unmatched__";
const CAMPAIGN_LEVEL = "__campaign_level__";

interface Bucket {
  outboundClicks?: number | null;
  landingPageViews?: number | null;
  receivedSessions: boolean;
  walkthroughsHeld: number;
  spend: number;
  impressions: number;
  clicks: number;
  videoViews: number;
  conversions: number;
  sessions: number;
  enquiries: number;
  contactWithheld: number;
  contacts: Set<string>;
  qualified: Set<string>;
}

const emptyBucket = (): Bucket => ({
  receivedSessions: false,
  walkthroughsHeld: 0,
  spend: 0,
  impressions: 0,
  clicks: 0,
  videoViews: 0,
  conversions: 0,
  sessions: 0,
  enquiries: 0,
  contactWithheld: 0,
  contacts: new Set(),
  qualified: new Set(),
});

function addInsight(b: Bucket, row: InsightRow) {
  b.spend += row.spend;
  b.impressions += row.impressions;
  b.clicks += row.clicks;
  b.outboundClicks = addObservedCount(b.outboundClicks, row.outboundClicks);
  b.landingPageViews = addObservedCount(b.landingPageViews, row.landingPageViews);
  b.videoViews += row.videoViews ?? 0;
  b.conversions += row.conversions;
}

function addEnquiry(b: Bucket, e: EnquiryRow) {
  b.enquiries += 1;
  if (e.contactId === null) {
    b.contactWithheld += 1;
    return;
  }
  b.contacts.add(e.contactId);
  if (e.status === "qualified") b.qualified.add(e.contactId);
  if (e.walkthroughHeld) b.walkthroughsHeld += 1;
}

function addSessions(b: Bucket, count: number) {
  b.sessions += count;
  b.receivedSessions = true;
}

function finish(b: Bucket): PerformanceMetrics {
  const spend = round2(b.spend);
  return {
    spend,
    impressions: b.impressions,
    clicks: b.clicks,
    outboundClicks: b.outboundClicks ?? null,
    landingPageViews: b.landingPageViews ?? null,
    measuredSessions: b.receivedSessions ? b.sessions : null,
    walkthroughsHeld: b.walkthroughsHeld,
    videoViews: b.videoViews,
    platformConversions: b.conversions,
    sessions: b.sessions,
    enquiries: b.enquiries,
    // Only brands that send such records see the field, so other reports keep their shape.
    ...(b.contactWithheld > 0 ? { contactWithheld: b.contactWithheld } : {}),
    uniqueContacts: b.contacts.size,
    qualifiedContacts: b.qualified.size,
    costPerQualified: costPerQualified(spend, b.qualified.size),
    overBenchmark: false,
  };
}

/**
 * Join platform spend with site enquiries by campaign (utm_campaign) and creative (utm_content),
 * and compute cost per qualified enquiry = spend ÷ unique qualified contacts.
 * A contact is qualified for a row when any of its enquiries in that row is qualified.
 */
/** Platforms that report each optional count. On those, a campaign or ad with no delivery in the range shows 0, not a dash. */
export const REPORTED_BY: Record<"outboundClicks" | "landingPageViews", ReadonlySet<Platform>> = {
  outboundClicks: new Set<Platform>(["linkedin", "google_ads", "meta", "microsoft_ads", "tiktok"]),
  landingPageViews: new Set<Platform>(["meta", "tiktok"]),
};

function zeroWhereReported(m: PerformanceMetrics, platform: Platform, tagged: boolean, hasTraffic: boolean): PerformanceMetrics {
  return {
    ...m,
    outboundClicks: m.outboundClicks ?? (REPORTED_BY.outboundClicks.has(platform) ? 0 : null),
    landingPageViews: m.landingPageViews ?? (REPORTED_BY.landingPageViews.has(platform) ? 0 : null),
    // GA4 is connected and the ad carries utm tags, but nobody arrived in this range: that is 0 sessions.
    measuredSessions: m.measuredSessions ?? (hasTraffic && tagged ? 0 : null),
  };
}

export function buildPerformanceReport(
  insights: InsightRow[],
  enquiries: EnquiryRow[],
  benchmark = HISTORICAL_TRACKER_REFERENCE_AED,
  traffic: TrafficInput[] = [],
): PerformanceReport {
  type CampaignAcc = {
    meta: Omit<CampaignPerformance, keyof PerformanceMetrics | "creatives">;
    bucket: Bucket;
    creatives: Map<string, { name: string; creativeId: string | null; utmContent: string | null; preview?: AdPreview | null; status?: string | null; dates?: AdDates | null; bucket: Bucket }>;
    creativeByUtm: Map<string, string | null>;
  };
  const campaigns = new Map<string, CampaignAcc>();
  const campaignByUtm: PaidCampaignIndex<string> = new Map();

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
          dates: row.campaignDates ?? null,
        },
        bucket: emptyBucket(),
        creatives: new Map(),
        creativeByUtm: new Map(),
      };
      campaigns.set(key, acc);
    }
    indexPaidCampaign(campaignByUtm, row.platform, row.utmCampaign, row.creativeId ? row.utmContent : null, key);
    if (!row.metadataOnly) addInsight(acc.bucket, row);
    const creativeKey = row.creativeId ?? CAMPAIGN_LEVEL;
    let creative = acc.creatives.get(creativeKey);
    if (!creative) {
      creative = {
        name: row.creativeName ?? row.creativeId ?? "(campaign level)",
        creativeId: row.creativeId,
        utmContent: firstKey(row.utmContent),
        preview: row.preview ?? null,
        status: row.creativeStatus ?? null,
        dates: row.creativeId ? (row.creativeDates ?? null) : null,
        bucket: emptyBucket(),
      };
      acc.creatives.set(creativeKey, creative);
    }
    if (!creative.preview && row.preview) creative.preview = row.preview;
    for (const utm of keysOf(row.utmContent)) indexAttribution(acc.creativeByUtm, utm, creativeKey);
    if (!row.metadataOnly) addInsight(creative.bucket, row);
  }

  const totals = emptyBucket();
  const unattributed = emptyBucket();
  const platformBuckets = new Map<Platform, Bucket>();
  const platformBucket = (p: Platform) => {
    let b = platformBuckets.get(p);
    if (!b) platformBuckets.set(p, (b = emptyBucket()));
    return b;
  };

  const findCampaign = (row: Pick<EnquiryRow, "utmSource" | "utmMedium" | "utmCampaign" | "utmContent">) => {
    const campaign = resolvePaidCampaign(campaignByUtm, row);
    return campaign ? campaigns.get(campaign) : undefined;
  };

  const findCreative = (acc: CampaignAcc, tag: string | null) => {
    const key = acc.creativeByUtm.get(matchKey(tag) ?? "");
    const matched = key ? acc.creatives.get(key) : undefined;
    if (matched) return matched.bucket;
    let unmatched = acc.creatives.get(UNMATCHED_CREATIVE);
    if (!unmatched) {
      unmatched = { name: "(no matching creative)", creativeId: null, utmContent: null, bucket: emptyBucket() };
      acc.creatives.set(UNMATCHED_CREATIVE, unmatched);
    }
    return unmatched.bucket;
  };

  for (const e of enquiries) {
    if (e.isSpam) continue;
    const acc = findCampaign(e);
    if (!acc) {
      addEnquiry(unattributed, e);
      continue;
    }
    addEnquiry(acc.bucket, e);
    addEnquiry(totals, e);
    addEnquiry(platformBucket(acc.meta.platform), e);
    addEnquiry(findCreative(acc, e.utmContent), e);
  }

  for (const t of traffic) {
    const acc = findCampaign(t);
    if (!acc) {
      addSessions(unattributed, t.sessions);
      continue;
    }
    addSessions(acc.bucket, t.sessions);
    addSessions(totals, t.sessions);
    addSessions(platformBucket(acc.meta.platform), t.sessions);
    addSessions(findCreative(acc, t.utmContent), t.sessions);
  }

  const campaignRows: CampaignPerformance[] = [...campaigns.values()].map((acc) => {
    const pb = platformBucket(acc.meta.platform);
    pb.spend += acc.bucket.spend;
    pb.impressions += acc.bucket.impressions;
    pb.clicks += acc.bucket.clicks;
    if (acc.bucket.impressions || acc.bucket.clicks || acc.bucket.spend) {
      for (const bucket of [pb, totals]) {
        bucket.outboundClicks = addObservedCount(bucket.outboundClicks, acc.bucket.outboundClicks);
        bucket.landingPageViews = addObservedCount(bucket.landingPageViews, acc.bucket.landingPageViews);
      }
    }
    pb.videoViews += acc.bucket.videoViews;
    pb.conversions += acc.bucket.conversions;
    totals.spend += acc.bucket.spend;
    totals.impressions += acc.bucket.impressions;
    totals.clicks += acc.bucket.clicks;
    totals.videoViews += acc.bucket.videoViews;
    totals.conversions += acc.bucket.conversions;
    const platform = acc.meta.platform;
    const hasTraffic = traffic.length > 0;
    return {
      ...acc.meta,
      ...zeroWhereReported(finish(acc.bucket), platform, acc.meta.utmCampaign != null, hasTraffic),
      creatives: [...acc.creatives.values()]
        .map((c) => ({
          creativeId: c.creativeId,
          creativeName: c.name,
          utmContent: c.utmContent,
          preview: c.preview ?? null,
          status: c.status ?? null,
          dates: c.dates ?? null,
          ...(c.creativeId ? zeroWhereReported(finish(c.bucket), platform, c.utmContent != null, hasTraffic) : finish(c.bucket)),
        }))
        .sort((a, b) => b.spend - a.spend),
    };
  });
  campaignRows.sort((a, b) => b.spend - a.spend);

  const u = finish(unattributed);
  return {
    benchmark,
    campaigns: campaignRows,
    totals: finish(totals),
    unattributed: { enquiries: u.enquiries, ...(u.contactWithheld ? { contactWithheld: u.contactWithheld } : {}), uniqueContacts: u.uniqueContacts, qualifiedContacts: u.qualifiedContacts, sessions: u.sessions, walkthroughsHeld: u.walkthroughsHeld },
    hasTraffic: traffic.length > 0,
    platforms: Object.fromEntries([...platformBuckets].map(([p, b]) => [p, finish(b)])),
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
