import { buildPerformanceReport, costPerQualified, matchKey, type EnquiryRow, type InsightRow, type PerformanceMetrics, type TrafficInput } from "./metrics";
import type { Platform } from "./types";

// Recruiting figures. TUEGO's HR Work Floor sends counts only (never a name, an email, a CV or a score),
// already without test records. Spend, tags and matching are the same as for the commercial campaigns;
// the commercial benchmark is not used here.

export interface RecruitingOpening {
  id: string;
  /** The role's address on the Careers page, e.g. "b2b-sales-partner". */
  slug: string;
  title: string;
  /** False once the role is closed: its figures stay, new links are not offered. */
  open: boolean;
}

/** Saved applications for one opening and one set of campaign tags. */
export interface RecruitingRow {
  openingId: string;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmContent: string | null;
  /** Unique applications saved in TUEGO. */
  applications: number;
  /** Of those, shortlisted by HR's screening. */
  shortlisted: number;
  /** Of those, interviews that actually took place. */
  interviewsHeld: number;
}

export interface RecruitingMetrics {
  spend: number;
  impressions: number;
  clicks: number;
  /** What the ad platform reports as conversions. Never mixed with applications saved in TUEGO. */
  platformConversions: number;
  sessions: number;
  applications: number;
  shortlisted: number;
  interviewsHeld: number;
  /** Spend ÷ shortlisted applications; null (not calculable) with none. */
  costPerQualifiedApplication: number | null;
  /** Spend ÷ interviews held; null (not calculable) with none. */
  costPerInterviewHeld: number | null;
}

export type RecruitingCounts = Pick<RecruitingMetrics, "applications" | "shortlisted" | "interviewsHeld">;

export interface RecruitingCampaign extends RecruitingMetrics {
  key: string;
  platform: Platform;
  campaignId: string;
  campaignName: string;
  campaignStatus: string | null;
  creatives: (RecruitingMetrics & { creativeId: string | null; creativeName: string; status: string | null })[];
}

export interface RecruitingRole extends RecruitingMetrics {
  opening: RecruitingOpening;
  campaigns: RecruitingCampaign[];
  /** Applications for this role whose link matched none of the role's campaigns. */
  unattributed: RecruitingCounts;
}

export interface RecruitingReport {
  roles: RecruitingRole[];
  /** Synced campaigns that carry no role tag: their spend is shown, never spread over roles. */
  untagged: RecruitingCampaign[];
  totals: RecruitingMetrics;
  unattributed: RecruitingCounts;
}

/** The utm_campaign that ties an ad to one role. */
export const recruitingCampaignTag = (slug: string) => `recruit_${slug}`;

/** The link for one role and one creative. Carries campaign tags only: nothing about the applicant. */
export function recruitingLink(careersUrl: string, slug: string, platform: Platform, creativeTag: string): string {
  const source = { meta: "meta", linkedin: "linkedin", google_ads: "google" }[platform];
  const medium = platform === "google_ads" ? "cpc" : "paid_social";
  const query = new URLSearchParams({ utm_source: source, utm_medium: medium, utm_campaign: recruitingCampaignTag(slug), utm_content: creativeTag });
  return `${careersUrl.replace(/\/$/, "")}/${slug}?${query}`;
}

function metrics(m: PerformanceMetrics): RecruitingMetrics {
  const interviewsHeld = m.walkthroughsHeld ?? 0;
  return {
    spend: m.spend,
    impressions: m.impressions,
    clicks: m.clicks,
    platformConversions: m.platformConversions,
    sessions: m.sessions,
    applications: m.uniqueContacts,
    shortlisted: m.qualifiedContacts,
    interviewsHeld,
    costPerQualifiedApplication: m.costPerQualified,
    costPerInterviewHeld: costPerQualified(m.spend, interviewsHeld),
  };
}

function campaignsOf(insights: InsightRow[], rows: RecruitingRow[], traffic: TrafficInput[]) {
  // The joining code counts unique contacts, so each counted application becomes one nameless row.
  const applications: EnquiryRow[] = rows.flatMap((row, r) =>
    Array.from({ length: row.applications }, (_, n) => ({
      contactId: `${r}:${n}`,
      utmSource: row.utmSource,
      utmMedium: row.utmMedium,
      utmCampaign: row.utmCampaign,
      utmContent: row.utmContent,
      status: n < row.shortlisted ? ("qualified" as const) : ("new" as const),
      walkthroughHeld: n < row.interviewsHeld,
      isSpam: false,
    })),
  );
  const report = buildPerformanceReport(insights, applications, undefined, traffic);
  const campaigns: RecruitingCampaign[] = report.campaigns.map((c) => ({
    key: c.key,
    platform: c.platform,
    campaignId: c.campaignId,
    campaignName: c.campaignName,
    campaignStatus: c.campaignStatus,
    ...metrics(c),
    creatives: c.creatives.map((a) => ({ creativeId: a.creativeId, creativeName: a.creativeName, status: a.status ?? null, ...metrics(a) })),
  }));
  const u = report.unattributed;
  return {
    campaigns,
    totals: metrics(report.totals),
    unattributed: { applications: u.uniqueContacts, shortlisted: u.qualifiedContacts, interviewsHeld: u.walkthroughsHeld ?? 0 },
  };
}

function add(total: RecruitingMetrics, m: RecruitingMetrics | RecruitingCounts) {
  for (const key of ["spend", "impressions", "clicks", "platformConversions", "sessions", "applications", "shortlisted", "interviewsHeld"] as const) {
    if (key in m) total[key] += (m as RecruitingMetrics)[key];
  }
}

/**
 * Spend, saved applications, shortlisted applications and interviews held, by role, campaign and creative.
 * shortcut: a campaign belongs to the role whose tag (recruit_<slug>) its link carries, so one campaign
 * serves one role; give campaigns a role setting if one campaign must ever advertise two roles.
 */
export function buildRecruitingReport(insights: InsightRow[], openings: RecruitingOpening[], rows: RecruitingRow[], traffic: TrafficInput[] = []): RecruitingReport {
  const tagsOf = (i: InsightRow) => (Array.isArray(i.utmCampaign) ? i.utmCampaign : [i.utmCampaign]).map(matchKey);
  const roleTags = new Set(openings.map((o) => matchKey(recruitingCampaignTag(o.slug))));
  const totals: RecruitingMetrics = { spend: 0, impressions: 0, clicks: 0, platformConversions: 0, sessions: 0, applications: 0, shortlisted: 0, interviewsHeld: 0, costPerQualifiedApplication: null, costPerInterviewHeld: null };
  const unattributed: RecruitingCounts = { applications: 0, shortlisted: 0, interviewsHeld: 0 };

  const roles = openings.map((opening): RecruitingRole => {
    const tag = matchKey(recruitingCampaignTag(opening.slug));
    const role = campaignsOf(insights.filter((i) => tagsOf(i).includes(tag)), rows.filter((r) => r.openingId === opening.id), traffic.filter((t) => matchKey(t.utmCampaign) === tag));
    // The role's own figures include the applications no campaign brought.
    const own = { ...role.totals };
    add(own, role.unattributed);
    add(totals, own);
    for (const key of ["applications", "shortlisted", "interviewsHeld"] as const) unattributed[key] += role.unattributed[key];
    return { opening, campaigns: role.campaigns, unattributed: role.unattributed, ...withCosts(own) };
  });

  const untagged = campaignsOf(insights.filter((i) => !tagsOf(i).some((t) => roleTags.has(t))), [], traffic.filter((t) => !roleTags.has(matchKey(t.utmCampaign))));
  add(totals, untagged.totals);
  return { roles, untagged: untagged.campaigns, totals: withCosts(totals), unattributed };
}

function withCosts(m: RecruitingMetrics): RecruitingMetrics {
  const spend = Math.round(m.spend * 100) / 100;
  return { ...m, spend, costPerQualifiedApplication: costPerQualified(spend, m.shortlisted), costPerInterviewHeld: costPerQualified(spend, m.interviewsHeld) };
}
