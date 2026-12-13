import Link from "next/link";
import { LABELS, PLATFORMS, addObservedCount, costPerQualified, type CampaignPerformance as CampaignRow, type PerformanceMetrics } from "@tuego/core";
import { CampaignPerformance, KpiStrip, adIsOpen, campaignState, TrendChart, formatInt, formatMoney, formatPct, pctChange, type Kpi } from "@tuego/ui";
import { includesReportSource } from "@/lib/brands";
import { brandDb } from "@/lib/brand";
import { isHr } from "@/lib/hr";
import { env } from "@/lib/env";
import { getT } from "@/lib/i18n";
import { PeriodControls, PRESETS } from "@/components/PeriodControls";
import { PlatformCard } from "@/components/PlatformCard";
import { comparisonFor, lastDays, loadDailySeries, loadDashboard, previousRange } from "@/server/reporting";
import { recentJobs } from "@/server/sync-service";

export async function generateMetadata() {
  const { t } = await getT();
  return { title: t("Paid ads") };
}

const isDate = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
const NO_DATA: PerformanceMetrics = {
  spend: 0,
  impressions: 0,
  clicks: 0,
  videoViews: 0,
  platformConversions: 0,
  sessions: 0,
  enquiries: 0,
  uniqueContacts: 0,
  qualifiedContacts: 0,
  costPerQualified: null,
  overBenchmark: false,
};

type Search = { from?: string; to?: string; days?: string; platform?: string; status?: string; synced?: string };

/** Running campaigns (and ones whose status is not known yet) go in the Active tab; paused and ended in the other. */
const isOpen = (c: CampaignRow) => {
  const s = campaignState(c.campaignStatus);
  return s === "active" || s === "unknown";
};

type AdRow = CampaignRow["creatives"][number];

/** The campaign row limited to some of its ads, with its figures added up from those ads. */
function withAds(c: CampaignRow, ads: AdRow[]): CampaignRow {
  const sum = (k: "spend" | "impressions" | "clicks" | "videoViews" | "platformConversions" | "sessions" | "enquiries" | "uniqueContacts" | "qualifiedContacts") =>
    ads.reduce((n, a) => n + (a[k] ?? 0), 0);
  const observed = (k: "outboundClicks" | "landingPageViews" | "measuredSessions") =>
    ads.reduce<number | null | undefined>((n, a) => (n === undefined ? (a[k] ?? null) : addObservedCount(n, a[k])), undefined) ?? null;
  const spend = Math.round(sum("spend") * 100) / 100;
  const qualifiedContacts = sum("qualifiedContacts");
  return {
    ...c,
    spend,
    impressions: sum("impressions"),
    clicks: sum("clicks"),
    videoViews: sum("videoViews"),
    platformConversions: sum("platformConversions"),
    sessions: sum("sessions"),
    enquiries: sum("enquiries"),
    // A contact who came through two of these ads counts in both.
    uniqueContacts: sum("uniqueContacts"),
    qualifiedContacts,
    walkthroughsHeld: ads.reduce((n, a) => n + (a.walkthroughsHeld ?? 0), 0),
    outboundClicks: observed("outboundClicks"),
    landingPageViews: observed("landingPageViews"),
    measuredSessions: observed("measuredSessions"),
    costPerQualified: costPerQualified(spend, qualifiedContacts),
    overBenchmark: false,
    creatives: ads,
  };
}

const hasActivity = (a: AdRow) => a.spend > 0 || a.impressions > 0 || a.enquiries > 0 || a.sessions > 0;

/**
 * Splits campaigns between the tabs. A paused or ended campaign goes to "Paused or ended" whole. An active campaign
 * stays in "Active" with its running ads (and its campaign-level rows); its paused, archived or removed ads go to
 * "Paused or ended" under the same campaign, so a closed ad never sits among running ones.
 */
function splitByStatus(campaigns: CampaignRow[]): { open: CampaignRow[]; closed: CampaignRow[] } {
  const open: CampaignRow[] = [];
  const closed: CampaignRow[] = [];
  for (const c of campaigns) {
    if (!isOpen(c)) {
      closed.push(c);
      continue;
    }
    const closedAds = c.creatives.filter((a) => a.creativeId && !adIsOpen(a.status));
    if (!closedAds.length) {
      open.push(c);
      continue;
    }
    const openAds = c.creatives.filter((a) => !closedAds.includes(a));
    if (openAds.some((a) => a.creativeId || hasActivity(a))) open.push(withAds(c, openAds));
    closed.push(withAds(c, closedAds));
  }
  return { open, closed };
}

/** The detail behind the Overview: every campaign and creative, by platform, with the period compared to the one before. */
export default async function PaidAdsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const { locale, t } = await getT();
  const days = PRESETS.find((d) => String(d) === sp.days) ?? 30;
  const custom = Boolean(isDate(sp.from) && isDate(sp.to));
  const range = custom ? { from: sp.from!, to: sp.to! } : lastDays(days);
  const prev = previousRange(range);

  const { db, brandId: brand } = await brandDb();
  const [data, before, series, jobs] = await Promise.all([
    loadDashboard(db, range, { includeUndeliveredAds: true, brand }),
    loadDashboard(db, prev, { brand }),
    loadDailySeries(db, range, brand),
    recentJobs(db, 1),
  ]);
  const lastSync = jobs[0]?.finishedAt ?? jobs[0]?.startedAt ?? null;
  // As on the Overview: for a brand that has just started, changes compare its latest days with the days just before.
  const cmp = await comparisonFor(db, brand, range, data, before, series);
  const { recent, now, then } = cmp;
  const { report } = data;
  const shownPlatforms = PLATFORMS.filter((pl) => includesReportSource(brand, pl) && (env.platformEnabled(pl) || report.platforms[pl]));
  const platform = shownPlatforms.find((pl) => pl === sp.platform) ?? null;

  const m = platform ? (report.platforms[platform] ?? NO_DATA) : report.totals;
  const n = platform ? (now.report.platforms[platform] ?? NO_DATA) : now.report.totals;
  const b = platform ? (then.report.platforms[platform] ?? NO_DATA) : then.report.totals;
  const currency = data.currencies.length === 1 ? data.currencies[0]! : "AED";
  const money = (v: number) => formatMoney(v, currency);
  const campaigns = report.campaigns.filter((c) => !platform || c.platform === platform);
  const status = sp.status === "closed" ? "closed" : "open";
  const { open: openCampaigns, closed: closedCampaigns } = splitByStatus(campaigns);
  const tabCampaigns = status === "closed" ? closedCampaigns : openCampaigns;
  const shortDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(locale === "it" ? "it-IT" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const dayRange = (r: { from: string; to: string }) => (r.from === r.to ? shortDate(r.from) : `${shortDate(r.from)} – ${shortDate(r.to)}`);
  const rangeQuery: Record<string, string> = custom ? { from: range.from, to: range.to } : { days: String(days) };
  const statusQuery: Record<string, string> = status === "closed" ? { status } : {};
  const tabHref = (pl: string | null) => `/ads?${new URLSearchParams({ ...rangeQuery, ...(pl ? { platform: pl } : {}), ...statusQuery })}`;
  const statusHref = (st: "open" | "closed") =>
    `/ads?${new URLSearchParams({ ...rangeQuery, ...(platform ? { platform } : {}), ...(st === "closed" ? { status: st } : {}) })}#campaigns`;

  const ctr = m.impressions ? m.clicks / m.impressions : 0;
  const kpis: Kpi[] = [
    { label: t("Spend"), value: money(m.spend), change: pctChange(n.spend, b.spend), lowerIsBetter: true },
    { label: t("Impressions"), value: formatInt(m.impressions), change: pctChange(n.impressions, b.impressions) },
    { label: t("Clicks"), value: formatInt(m.clicks), change: pctChange(n.clicks, b.clicks), hint: t("CTR {pct}", { pct: formatPct(ctr) }) },
    { label: t("Video views"), value: formatInt(m.videoViews), change: pctChange(n.videoViews, b.videoViews) },
    {
      label: t("Platform conversions"),
      value: formatInt(Math.round(m.platformConversions)),
      change: pctChange(n.platformConversions, b.platformConversions),
      hint: t("Platform goals can include video activity"),
    },
    { label: t("Outbound clicks"), value: formatInt(m.outboundClicks) },
    { label: t("Landing page views"), value: formatInt(m.landingPageViews) },
    { label: t("GA4 sessions"), value: formatInt(m.measuredSessions) },
    { label: t("Walkthroughs held"), value: formatInt(m.walkthroughsHeld) },
    { label: t("Enquiries"), value: formatInt(m.enquiries), change: pctChange(n.enquiries, b.enquiries), hint: t("{n} unique contacts", { n: formatInt(m.uniqueContacts) }) },
    { label: t("Qualified|count"), value: formatInt(m.qualifiedContacts), change: pctChange(n.qualifiedContacts, b.qualifiedContacts), hint: t("Unique contacts") },
    {
      label: t("Cost / qualified"),
      value: m.costPerQualified == null ? t("Not calculable") : money(m.costPerQualified),
      change: pctChange(n.costPerQualified, b.costPerQualified),
      lowerIsBetter: true,
    },
  ];

  // HR: no enquiries here. Applicants per ad are on Results.
  const hr = isHr();
  if (hr) kpis.splice(4);

  const synced = sp.synced?.match(/^(\d+)of(\d+)$/);
  const spendSeries = platform ? (series.spendByPlatform[platform] ?? series.dates.map(() => 0)) : series.spend;
  const cardPlatforms = platform ? [platform] : shownPlatforms;

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>{t("Paid ads")}</h1>
          <p className="muted">
            {recent
              ? t("{from} – {to} · nothing in {prevFrom} – {prevTo}, so changes compare {cur} with {before} · Dubai enquiry dates", {
                  from: shortDate(range.from),
                  to: shortDate(range.to),
                  prevFrom: shortDate(prev.from),
                  prevTo: shortDate(prev.to),
                  cur: dayRange(recent.current),
                  before: dayRange(recent.previous),
                })
              : t("{from} – {to} · changes compare with {prevFrom} – {prevTo} · Dubai enquiry dates", {
                  from: shortDate(range.from),
                  to: shortDate(range.to),
                  prevFrom: shortDate(prev.from),
                  prevTo: shortDate(prev.to),
                })}
            {cmp.today && (cmp.today.mode === "same_time" || recent) && (
              <>
                {" · "}
                {cmp.today.mode === "same_time"
                  ? t("today until {time} against the same time on {day}", {
                      time: new Date().toLocaleTimeString(locale === "it" ? "it-IT" : "en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dubai" }),
                      day: shortDate((recent?.previous ?? prev).to),
                    })
                  : t("today is still running: its figures so far stand against all of {day}", { day: shortDate((recent?.previous ?? prev).to) })}
              </>
            )}
          </p>
        </div>
        <PeriodControls brandId={brand} basePath="/ads" days={days} custom={custom} range={range} lastSync={lastSync} keep={{ ...(platform ? { platform } : {}), ...statusQuery }} t={t} locale={locale} />
      </div>

      {sp.synced && (
        <p className="banner">
          {synced
            ? t("Sync finished: {ok} of {total} sources succeeded. Campaign status and figures are refreshed everywhere.", { ok: synced[1]!, total: synced[2]! })
            : t("Sync finished: {n} sources succeeded. Campaign status and figures are refreshed everywhere.", { n: sp.synced })}
        </p>
      )}
      {data.currencies.length > 1 && <p className="banner banner-error">{t("Spend comes in several currencies ({list}); totals add them as-is.", { list: data.currencies.join(", ") })}</p>}

      <nav className="chips chips-wide" aria-label={t("Platform")}>
        <Link href={tabHref(null)} aria-current={!platform ? "true" : undefined}>
          {t("All platforms")}
        </Link>
        {shownPlatforms.map((pl) => (
          <Link key={pl} href={tabHref(pl)} aria-current={platform === pl ? "true" : undefined}>
            {t(LABELS.platform[pl])}
          </Link>
        ))}
      </nav>

      <KpiStrip
        items={kpis}
        caption={
          hr
            ? "The Enquiries and Qualified columns below stay at 0 here. Applicants for each ad are under Results."
            : platform
            ? t("{platform} only. Enquiries are matched by paid source, campaign and creative tags.", { platform: t(LABELS.platform[platform]) })
            : t("All platforms. Enquiries are matched by paid source, campaign and creative tags.")
        }
        t={t}
      />

      <div>
        <TrendChart
          title={platform ? t("{platform} trend", { platform: t(LABELS.platform[platform]) }) : t("Trends")}
          dates={series.dates}
          series={[
            { key: "spend", label: t("Spend"), values: spendSeries, format: money },
            ...(platform
              ? []
              : [
                  { key: "clicks", label: t("Clicks"), values: series.clicks },
                  ...(hr ? [] : [{ key: "enquiries", label: t("Enquiries"), values: series.enquiries }]),
                ]),
          ]}
          t={t}
        />
      </div>

      <section className="tt-card" id="campaigns">
        <div className="tt-panel-head">
          <h3 className="tt-h3">{t("Campaigns and ads")}</h3>
          <Link href="/settings" className="tt-link-quiet">
            {t("Campaign matching in Settings →")}
          </Link>
        </div>
        <nav className="chips campaign-tabs" aria-label={t("Campaign status")}>
          <Link href={statusHref("open")} aria-current={status === "open" ? "true" : undefined}>
            {t("Active ({n})", { n: openCampaigns.length })}
          </Link>
          <Link href={statusHref("closed")} aria-current={status === "closed" ? "true" : undefined}>
            {t("Paused or ended ({n})", { n: closedCampaigns.length })}
          </Link>
        </nav>
        {campaigns.length > 0 && tabCampaigns.length === 0 ? (
          <p className="tt-empty">
            {status === "open"
              ? t("No active campaigns in this period. Paused and ended ones are under “Paused or ended”.")
              : t("No paused or ended campaigns in this period.")}
          </p>
        ) : (
          <CampaignPerformance report={{ ...report, campaigns: tabCampaigns, totals: m }} showTotals={(status === "closed" ? openCampaigns : closedCampaigns).length === 0} currency={currency} t={t} />
        )}
      </section>

      <div className="tt-panels" aria-label={t("Platforms")}>
        {!hr && cardPlatforms.map((pl) => (
          <PlatformCard key={pl} platform={pl} data={data} now={now} before={then} series={series.spendByPlatform[pl] ?? []} dates={series.dates} money={money} locale={locale} t={t} />
        ))}
      </div>
    </div>
  );
}
