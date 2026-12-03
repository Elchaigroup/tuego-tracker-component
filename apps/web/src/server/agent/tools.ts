import "server-only";
import { z } from "zod";
import type { DateRange, PerformanceMetrics } from "@tuego/core";
import type { Db } from "@/db/client";
import type { Brand } from "@/lib/brands";
import { listCampaignMappings } from "../reporting";
import { derive, loadReportData, type BreakdownDimension, type ReportData } from "../report-data";
import { recentJobs } from "../sync-service";
import { defineTool, type AgentTool } from "./engine";

// Read-only tools over the tracker's own figures. They return the same numbers the pages and exports show,
// aggregated: no names, emails, phone numbers or free text from enquiries ever reach the model.

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD");
const rangeSchema = z
  .object({ from: day, to: day })
  .refine((r) => r.from <= r.to, "from must be on or before to")
  .refine((r) => (Date.parse(r.to) - Date.parse(r.from)) / 86400_000 <= 400, "at most 400 days");
const rangeProps = {
  from: { type: "string", description: "First day, YYYY-MM-DD (UTC)." },
  to: { type: "string", description: "Last day, YYYY-MM-DD (UTC), inclusive." },
};

const r2 = (v: number | null) => (v == null ? null : Math.round(v * 100) / 100);
const r4 = (v: number | null) => (v == null ? null : Math.round(v * 10000) / 10000);

/** A row's totals plus every ratio, rounded the way the pages show them. */
function metrics(m: PerformanceMetrics) {
  const d = derive(m);
  return {
    spend: r2(m.spend),
    impressions: m.impressions,
    clicks: m.clicks,
    videoViews: m.videoViews,
    platformConversions: m.platformConversions,
    matchedSessions: m.sessions,
    enquiries: m.enquiries,
    uniqueContacts: m.uniqueContacts,
    qualifiedContacts: m.qualifiedContacts,
    ctr: r4(d.ctr),
    cpc: r2(d.cpc),
    cpm: r2(d.cpm),
    costPerView: r4(d.costPerView),
    costPerEnquiry: r2(d.costPerEnquiry),
    costPerQualified: r2(d.costPerQualified),
    enquiryRatePerClick: r4(d.enquiryRate),
    qualificationRate: r4(d.qualificationRate),
    overBenchmark: m.overBenchmark,
  };
}

/** The tools, sharing one cache of report data per date range for the length of a run. */
export function dataTools(db: Db): AgentTool[] {
  const cache = new Map<string, Promise<ReportData>>();
  const load = (r: DateRange) => {
    const k = `${r.from}:${r.to}`;
    if (!cache.has(k)) cache.set(k, loadReportData(db, r));
    return cache.get(k)!;
  };

  return [
    defineTool({
      name: "get_period_summary",
      description:
        "Headline figures for a period and the period of the same length just before it: paid-ad totals with every ratio, totals per platform, " +
        "all-source site sessions and enquiries (paid or not), enquiries that matched no campaign, the cost-per-qualified target, currency and when each source last synced. Start here.",
      inputSchema: { type: "object", properties: rangeProps, required: ["from", "to"] },
      schema: rangeSchema,
      run: async (range) => {
        const d = await load(range);
        return {
          range: d.range,
          previousRange: d.previousRange,
          currency: d.currency,
          currenciesSeen: d.currencies,
          costPerQualifiedTarget: d.benchmark,
          includesSampleData: d.hasSampleData,
          paid: metrics(d.report.totals),
          paidPrevious: metrics(d.previousReport.totals),
          perPlatform: Object.fromEntries(Object.entries(d.report.platforms).map(([p, m]) => [p, metrics(m!)])),
          allSources: d.all,
          allSourcesPrevious: d.previousAll,
          enquiriesMatchingNoCampaign: d.report.unattributed,
          lastSuccessfulSync: d.lastSync,
          platformsShown: d.platforms,
        };
      },
    }),
    defineTool({
      name: "get_campaigns",
      description:
        "Every paid campaign with spend in the period: platform, ID, name, status at last sync, the utm_campaign it matches, all metrics and ratios, " +
        "the same campaign's figures in the previous period, and its creative count.",
      inputSchema: { type: "object", properties: rangeProps, required: ["from", "to"] },
      schema: rangeSchema,
      run: async (range) => {
        const d = await load(range);
        const before = new Map(d.previousReport.campaigns.map((c) => [c.key, c]));
        return d.report.campaigns.map((c) => ({
          platform: c.platform,
          campaignId: c.campaignId,
          name: c.campaignName,
          status: c.campaignStatus,
          utmCampaign: c.utmCampaign,
          ...metrics(c),
          previous: before.has(c.key) ? metrics(before.get(c.key)!) : null,
          creatives: c.creatives.length,
        }));
      },
    }),
    defineTool({
      name: "get_creatives",
      description: "Ad-level (creative) figures in the period, optionally for one campaign ID. Includes the utm_content each creative matches.",
      inputSchema: {
        type: "object",
        properties: { ...rangeProps, campaign_id: { type: "string", description: "Optional campaign ID to filter by." } },
        required: ["from", "to"],
      },
      schema: z.object({ from: day, to: day, campaign_id: z.string().optional() }),
      run: async ({ from, to, campaign_id }) => {
        const d = await load({ from, to });
        return d.report.campaigns
          .filter((c) => !campaign_id || c.campaignId === campaign_id)
          .flatMap((c) =>
            c.creatives.map((cr) => ({ platform: c.platform, campaignId: c.campaignId, campaign: c.campaignName, creativeId: cr.creativeId, creative: cr.creativeName, utmContent: cr.utmContent, ...metrics(cr) })),
          );
      },
    }),
    defineTool({
      name: "get_daily",
      description: "Day by day totals for the period (UTC days): spend, clicks, impressions, matched sessions, engaged sessions, enquiries, and spend per platform.",
      inputSchema: { type: "object", properties: rangeProps, required: ["from", "to"] },
      schema: rangeSchema,
      run: async (range) => {
        const d = (await load(range)).daily;
        return d.dates.map((date, i) => ({
          date,
          spend: r2(d.spend[i]!),
          clicks: d.clicks[i],
          impressions: d.impressions[i],
          sessions: d.sessions[i],
          engagedSessions: d.engagedSessions[i],
          enquiries: d.enquiries[i],
          spendByPlatform: Object.fromEntries(Object.entries(d.spendByPlatform).map(([p, v]) => [p, r2(v[i]!)])),
        }));
      },
    }),
    defineTool({
      name: "get_site_traffic",
      description: "GA4 website sessions in the period grouped by utm_campaign, source and medium (top 150 rows by sessions), with engaged sessions, users and key events.",
      inputSchema: { type: "object", properties: rangeProps, required: ["from", "to"] },
      schema: rangeSchema,
      run: async (range) => [...(await load(range)).traffic].sort((a, b) => b.sessions - a.sessions).slice(0, 150),
    }),
    defineTool({
      name: "get_enquiry_breakdown",
      description:
        "Counts of enquiries (all sources, spam and test excluded), unique contacts and qualified contacts by one dimension: " +
        "status, workflow, companySize, city (TUEGO walkthrough form), orgType, gpu, duration (Center AI Vision GPU capacity request), " +
        "decisionRole, workflowFit, source (utm_source) or campaign. Counts only, no personal data.",
      inputSchema: {
        type: "object",
        properties: {
          ...rangeProps,
          dimension: { type: "string", enum: ["status", "workflow", "companySize", "city", "orgType", "gpu", "duration", "decisionRole", "workflowFit", "source", "campaign"] },
        },
        required: ["from", "to", "dimension"],
      },
      schema: z.object({ from: day, to: day, dimension: z.enum(["status", "workflow", "companySize", "city", "orgType", "gpu", "duration", "decisionRole", "workflowFit", "source", "campaign"]) }),
      run: async ({ from, to, dimension }) => (await load({ from, to })).breakdowns[dimension as BreakdownDimension],
    }),
    defineTool({
      name: "get_ad_rows",
      description:
        "Raw synced rows exactly as stored: one per day, platform, campaign and creative (spend, currency, impressions, clicks, video views, platform conversions). " +
        "Use to check a figure against the ad platform's own report. Up to 300 rows: filter by platform or campaign for long periods.",
      inputSchema: {
        type: "object",
        properties: {
          ...rangeProps,
          platform: { type: "string", enum: ["linkedin", "google_ads", "meta", "microsoft_ads", "tiktok"] },
          campaign_id: { type: "string" },
        },
        required: ["from", "to"],
      },
      schema: z.object({ from: day, to: day, platform: z.enum(["linkedin", "google_ads", "meta", "microsoft_ads", "tiktok"]).optional(), campaign_id: z.string().optional() }),
      run: async ({ from, to, platform, campaign_id }) => {
        const rows = (await load({ from, to })).rawAds.filter((r) => (!platform || r.platform === platform) && (!campaign_id || r.campaignId === campaign_id));
        const names = Object.fromEntries(rows.map((r) => [r.campaignId, r.campaignName]));
        return {
          totalRows: rows.length,
          campaignNames: names,
          rows: rows.slice(0, 300).map((r) => ({ date: r.date, platform: r.platform, campaignId: r.campaignId, creativeId: r.creativeId, spend: r2(r.spend), currency: r.currency, impressions: r.impressions, clicks: r.clicks, videoViews: r.videoViews, conversions: r.conversions })),
        };
      },
    }),
    defineTool({
      name: "get_setup_and_sync",
      description:
        "How data gets in: the last 15 sync jobs (status, rows, errors), and every campaign's matching setup " +
        "(manual utm_campaign override and the tags detected in its ads). Use it to explain missing, late or unmatched numbers.",
      inputSchema: { type: "object", properties: {} },
      schema: z.object({}),
      run: async () => {
        const [jobs, campaigns] = await Promise.all([recentJobs(db, 15), listCampaignMappings(db)]);
        return {
          recentJobs: jobs.map((j) => ({ kind: j.kind, params: j.params, trigger: j.trigger, status: j.status, startedAt: j.startedAt, finishedAt: j.finishedAt, error: j.error, result: j.result })),
          campaignMatching: campaigns.map((c) => ({
            platform: c.platform,
            campaignId: c.id,
            name: c.name,
            status: c.status,
            overrideUtmCampaign: c.utmCampaign,
            detectedUtmCampaign: c.detectedUtmCampaign,
            isSample: c.isSample,
          })),
        };
      },
    }),
  ];
}

/** How every number in the tracker is produced, for one brand. Part of each agent's system prompt. */
export const definitions = (brand: Pick<Brand, "name" | "website">) => `
How the tracker's numbers for ${brand.name} are produced:
- Sources: LinkedIn Ads, Google Ads and Meta Ads (spend, impressions, clicks, video views, platform conversions, per day, campaign and creative), GA4 (site sessions by utm_campaign/source/medium), and enquiries posted by ${brand.website}.
- Sync: every 30 minutes the tracker replaces the last 7 full days plus today for each source. Days are UTC in the tracker. Google Ads reports days in the ad account's time zone (Asia/Dubai, UTC+4), so a single day can differ from Google's own screen by the hours around midnight; totals over a week match. A figure in a platform's UI can be ahead of the tracker by up to 30 minutes, and platforms revise recent days (invalid clicks removed, late conversions) for up to a few days.
- Currency: spend is in the ad account's currency (AED). If platforms report different currencies, totals add them as-is and the page warns.
- Paid totals (Spend, Impressions, Clicks, Video views) are paid campaigns only.
- Site sessions on the Overview count every source in GA4; "from matched campaigns" is the part whose utm_campaign matched a paid campaign.
- Enquiries count every form submission in the period except spam (honeypot filled) and test records (preview sites, reserved test email domains such as example.com, or "QA test" as the name). Qualified counts contacts (people, by work email) a reviewer marked qualified, once each even if they enquired several times.
- Matching an enquiry or session to a campaign uses its utm_campaign: a manual override tag set in Settings, else the tags read from the campaign's ads' landing URLs, else the platform campaign ID, else the campaign name (case-insensitive). Creatives match the same way by utm_content. Unmatched enquiries are counted in totals but credited to no campaign.
- Ratios: CTR = clicks ÷ impressions. CPC = spend ÷ clicks. CPM = spend ÷ impressions × 1000. Cost per view = spend ÷ video views. Cost per enquiry = spend ÷ matched enquiries. Cost per qualified = spend ÷ matched qualified contacts. Enquiry rate = matched enquiries ÷ clicks. Qualification rate = qualified ÷ unique contacts. A ratio with a zero denominator is shown as "—".
- Benchmark: the cost-per-qualified target. A campaign is "over benchmark" / off track when its cost per qualified is above the target, or when it has spent more than the target with no qualified contact yet.
- Changes (↑/↓ %) compare with the period of the same length immediately before.
- Video views are Google's TrueView views and Meta/LinkedIn video views; platform conversions are each platform's own conversion count, not tracker enquiries.
`.trim();
