import { and, eq, gte, lt, lte, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { adCampaigns, adCreatives, adInsightsDaily } from "@/db/schema";
import { hrApplicants, hrVisits } from "@/db/hr-schema";
import { PLATFORM_SOURCE, PROGRESSED, type ApplicantStatus, type Source } from "@/lib/hr";
import { listJobs } from "./jobs";

export interface ResultRow {
  key: string;
  label: string;
  note?: string;
  source?: Source;
  /** AED, or null when no ad campaign is matched (so cost is unknown rather than zero). */
  spend: number | null;
  /** Ad figures, for campaigns matched to a job. */
  impressions: number;
  clicks: number;
  /** Arrivals at the careers site, job pages opened, and application forms started. */
  visitors: number;
  visits: number;
  started: number;
  applicants: number;
  shortlisted: number;
  hired: number;
}

const dayStart = (d: string) => `${d}T00:00:00+04:00`;
const nextDay = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/**
 * Visits, applicants and ad spend for a period (Dubai days), by source, job and ad. A campaign's spend counts only when the
 * campaign is linked to a job, or its ads brought visits to one: the ad account may hold other campaigns too.
 */
export async function loadResults(db: Db, range: { from: string; to: string }) {
  const from = dayStart(range.from);
  const to = dayStart(nextDay(range.to));
  const n = sql<number>`count(*)::int`;
  const [jobs, visits, people, campaigns, creatives, spend] = await Promise.all([
    listJobs(db),
    db.select({ jobId: hrVisits.jobId, kind: hrVisits.kind, source: hrVisits.source, campaign: hrVisits.utmCampaign, content: hrVisits.utmContent, n }).from(hrVisits).where(and(gte(hrVisits.createdAt, from), lt(hrVisits.createdAt, to))).groupBy(hrVisits.jobId, hrVisits.kind, hrVisits.source, hrVisits.utmCampaign, hrVisits.utmContent),
    db.select({ jobId: hrApplicants.jobId, source: hrApplicants.source, campaign: hrApplicants.utmCampaign, content: hrApplicants.utmContent, status: hrApplicants.status, n }).from(hrApplicants).where(and(gte(hrApplicants.createdAt, from), lt(hrApplicants.createdAt, to))).groupBy(hrApplicants.jobId, hrApplicants.source, hrApplicants.utmCampaign, hrApplicants.utmContent, hrApplicants.status),
    db.select({ platform: adCampaigns.platform, id: adCampaigns.id, name: adCampaigns.name }).from(adCampaigns),
    db.select({ platform: adCreatives.platform, id: adCreatives.id, name: adCreatives.name, campaignId: adCreatives.campaignId }).from(adCreatives),
    db.select({ platform: adInsightsDaily.platform, campaignId: adInsightsDaily.campaignId, creativeId: adInsightsDaily.creativeId, spend: sql<number>`sum(${adInsightsDaily.spend})::float`, impressions: sql<number>`sum(${adInsightsDaily.impressions})::int`, clicks: sql<number>`sum(${adInsightsDaily.clicks})::int` }).from(adInsightsDaily).where(and(gte(adInsightsDaily.date, range.from), lte(adInsightsDaily.date, range.to))).groupBy(adInsightsDaily.platform, adInsightsDaily.campaignId, adInsightsDaily.creativeId),
  ]);

  const campaignOf = (source: Source, tag: string) =>
    tag ? campaigns.find((c) => PLATFORM_SOURCE[c.platform] === source && (c.id === tag || c.name.toLowerCase() === tag.toLowerCase())) : undefined;

  // Which job each campaign belongs to: the one it is linked to, else the one its ads sent most people to.
  const campaignJob = new Map<string, string>();
  const pull = new Map<string, Map<string, number>>();
  for (const r of [...visits, ...people]) {
    const c = campaignOf(r.source, r.campaign);
    if (!c || !r.jobId) continue;
    const m = pull.get(`${c.platform}:${c.id}`) ?? new Map<string, number>();
    m.set(r.jobId, (m.get(r.jobId) ?? 0) + r.n);
    pull.set(`${c.platform}:${c.id}`, m);
  }
  for (const [c, m] of pull) campaignJob.set(c, [...m].sort((x, y) => y[1] - x[1])[0]![0]);
  for (const j of jobs) for (const c of j.campaigns) campaignJob.set(c, j.id);

  const bySource = new Map<string, ResultRow>();
  const byJob = new Map<string, ResultRow>();
  const byAd = new Map<string, ResultRow>();
  const row = (m: Map<string, ResultRow>, key: string, init: () => Partial<ResultRow> & { label: string }) =>
    m.get(key) ?? m.set(key, { key, spend: null, impressions: 0, clicks: 0, visitors: 0, visits: 0, started: 0, applicants: 0, shortlisted: 0, hired: 0, ...init() }).get(key)!;
  for (const j of jobs) row(byJob, j.id, () => ({ label: j.title, note: j.location }));
  const adRow = (source: Source, campaign: string, content: string) => {
    const c = campaignOf(source, campaign);
    const cr = c && content ? creatives.find((x) => x.platform === c.platform && (x.id === content || x.name === content)) : undefined;
    const key = c ? `${c.platform}:${c.id}:${cr?.id ?? content}` : `${source}:${campaign}:${content}`;
    return row(byAd, key, () => ({ source, label: cr?.name || content || c?.name || campaign, note: c?.name ?? campaign }));
  };
  const add = (r: { jobId: string | null; source: Source; campaign: string; content: string }, f: (x: ResultRow) => void) => {
    f(row(bySource, r.source, () => ({ label: r.source, source: r.source })));
    if (r.jobId && byJob.has(r.jobId)) f(byJob.get(r.jobId)!);
    if (r.campaign || r.content) f(adRow(r.source, r.campaign, r.content));
  };
  for (const v of visits) add(v, (x) => void (x[v.kind === "visit" ? "visitors" : v.kind === "start" ? "started" : "visits"] += v.n));
  for (const p of people)
    add(p, (x) => {
      x.applicants += p.n;
      if (PROGRESSED.includes(p.status as ApplicantStatus)) x.shortlisted += p.n;
      if (p.status === "hired") x.hired += p.n;
    });
  let totalSpend = 0;
  for (const s of spend) {
    const jobId = campaignJob.get(`${s.platform}:${s.campaignId}`);
    const source = PLATFORM_SOURCE[s.platform];
    if (!jobId || !source) continue;
    totalSpend += s.spend;
    const bump = (x: ResultRow) => {
      x.spend = (x.spend ?? 0) + s.spend;
      x.impressions += s.impressions;
      x.clicks += s.clicks;
    };
    bump(row(bySource, source, () => ({ label: source, source })));
    if (byJob.has(jobId)) bump(byJob.get(jobId)!);
    bump(adRow(source, s.campaignId, s.creativeId));
  }
  const sort = (m: Map<string, ResultRow>) => [...m.values()].sort((a, b) => b.applicants - a.applicants || b.visits - a.visits || (b.spend ?? 0) - (a.spend ?? 0));
  const sources = sort(bySource);
  return { sources, jobs: sort(byJob), ads: sort(byAd), totalSpend, matchedCampaigns: campaignJob.size };
}

/** Daily counts for the last `days` Dubai days, oldest first. */
export async function dailyCounts(db: Db, table: typeof hrApplicants | typeof hrVisits, days: string[], kind?: "visit" | "job" | "start"): Promise<number[]> {
  const day = sql<string>`to_char(${table.createdAt} at time zone 'Asia/Dubai', 'YYYY-MM-DD')`;
  const rows = await db.select({ day, n: sql<number>`count(*)::int` }).from(table).where(and(gte(table.createdAt, dayStart(days[0]!)), kind ? eq(hrVisits.kind, kind) : undefined)).groupBy(sql`1`);
  const m = new Map(rows.map((r) => [r.day, r.n]));
  return days.map((d) => m.get(d) ?? 0);
}

/** The last n Dubai days as YYYY-MM-DD, oldest first. */
export function lastDubaiDays(n: number, now = new Date()): string[] {
  const today = Date.parse(now.toLocaleDateString("en-CA", { timeZone: "Asia/Dubai" }) + "T00:00:00Z");
  return Array.from({ length: n }, (_, i) => new Date(today - (n - 1 - i) * 86_400_000).toISOString().slice(0, 10));
}

export async function statusCounts(db: Db): Promise<Record<ApplicantStatus, number>> {
  const rows = await db.select({ status: hrApplicants.status, n: sql<number>`count(*)::int` }).from(hrApplicants).groupBy(hrApplicants.status);
  const out: Record<ApplicantStatus, number> = { new: 0, shortlisted: 0, interview: 0, offer: 0, hired: 0, rejected: 0 };
  for (const r of rows) out[r.status] = r.n;
  return out;
}
