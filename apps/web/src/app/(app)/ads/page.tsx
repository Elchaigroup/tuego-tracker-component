import Link from "next/link";
import { LABELS, PLATFORMS, type PerformanceMetrics } from "@tuego/core";
import { BenchmarkTracker, CampaignPerformance, KpiStrip, TrendChart, formatInt, formatMoney, formatPct, pctChange, type Kpi } from "@tuego/ui";
import { getDb } from "@/db/client";
import { env } from "@/lib/env";
import { PeriodControls, PRESETS } from "@/components/PeriodControls";
import { PlatformCard } from "@/components/PlatformCard";
import { goalsFor } from "@/server/benchmark";
import { lastDays, loadDailySeries, loadDashboard, previousRange } from "@/server/reporting";
import { recentJobs } from "@/server/sync-service";

export const metadata = { title: "Paid ads" };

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

type Search = { from?: string; to?: string; days?: string; platform?: string; synced?: string };

/** The detail behind the Overview: every campaign and creative, by platform, with the period compared to the one before. */
export default async function PaidAdsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const days = PRESETS.find((d) => String(d) === sp.days) ?? 30;
  const custom = Boolean(isDate(sp.from) && isDate(sp.to));
  const range = custom ? { from: sp.from!, to: sp.to! } : lastDays(days);
  const prev = previousRange(range);

  const db = getDb();
  const [data, before, series, jobs] = await Promise.all([
    loadDashboard(db, range),
    loadDashboard(db, prev),
    loadDailySeries(db, range),
    recentJobs(db, 1),
  ]);
  const lastSync = jobs[0]?.finishedAt ?? jobs[0]?.startedAt ?? null;
  const { report } = data;
  const shownPlatforms = PLATFORMS.filter((pl) => env.platformEnabled(pl) || report.platforms[pl]);
  const platform = shownPlatforms.find((pl) => pl === sp.platform) ?? null;

  const m = platform ? (report.platforms[platform] ?? NO_DATA) : report.totals;
  const b = platform ? (before.report.platforms[platform] ?? NO_DATA) : before.report.totals;
  const currency = data.currencies.length === 1 ? data.currencies[0]! : "USD";
  const money = (v: number) => formatMoney(v, currency);
  const campaigns = report.campaigns.filter((c) => !platform || c.platform === platform);
  const { counts, rows } = goalsFor(campaigns, report.benchmark, money);
  const shortDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const rangeQuery: Record<string, string> = custom ? { from: range.from, to: range.to } : { days: String(days) };
  const tabHref = (pl: string | null) => `/ads?${new URLSearchParams({ ...rangeQuery, ...(pl ? { platform: pl } : {}) })}`;

  const ctr = m.impressions ? m.clicks / m.impressions : null;
  const kpis: Kpi[] = [
    { label: "Spend", value: money(m.spend), change: pctChange(m.spend, b.spend), lowerIsBetter: true },
    { label: "Impressions", value: formatInt(m.impressions), change: pctChange(m.impressions, b.impressions) },
    { label: "Clicks", value: formatInt(m.clicks), change: pctChange(m.clicks, b.clicks), hint: `CTR ${formatPct(ctr)}` },
    { label: "Video views", value: formatInt(m.videoViews), change: pctChange(m.videoViews, b.videoViews) },
    { label: "Platform conversions", value: formatInt(Math.round(m.platformConversions)), change: pctChange(m.platformConversions, b.platformConversions), hint: "As reported by the platform" },
    { label: "Enquiries", value: formatInt(m.enquiries), change: pctChange(m.enquiries, b.enquiries), hint: `${formatInt(m.uniqueContacts)} unique contacts` },
    { label: "Qualified", value: formatInt(m.qualifiedContacts), change: pctChange(m.qualifiedContacts, b.qualifiedContacts), hint: "Unique contacts" },
    {
      label: "Cost / qualified",
      value: m.costPerQualified == null ? "—" : money(m.costPerQualified),
      change: pctChange(m.costPerQualified, b.costPerQualified),
      lowerIsBetter: true,
      alert: m.overBenchmark,
      hint: `Benchmark ${money(report.benchmark)}`,
    },
  ];

  const spendSeries = platform ? (series.spendByPlatform[platform] ?? series.dates.map(() => 0)) : series.spend;
  const cardPlatforms = platform ? [platform] : shownPlatforms;

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Paid ads</h1>
          <p className="muted">
            {shortDate(range.from)} – {shortDate(range.to)} · changes compare with {shortDate(prev.from)} – {shortDate(prev.to)} · UTC
          </p>
        </div>
        <PeriodControls basePath="/ads" days={days} custom={custom} range={range} lastSync={lastSync} keep={platform ? { platform } : {}} />
      </div>

      {sp.synced && <p className="banner">Sync finished: {sp.synced.replace("of", " of ")} sources succeeded. Campaign status and figures are refreshed everywhere.</p>}
      {data.currencies.length > 1 && <p className="banner banner-error">Spend comes in several currencies ({data.currencies.join(", ")}); totals add them as-is.</p>}

      <nav className="chips chips-wide" aria-label="Platform">
        <Link href={tabHref(null)} aria-current={!platform ? "true" : undefined}>
          All platforms
        </Link>
        {shownPlatforms.map((pl) => (
          <Link key={pl} href={tabHref(pl)} aria-current={platform === pl ? "true" : undefined}>
            {LABELS.platform[pl]}
          </Link>
        ))}
      </nav>

      <KpiStrip items={kpis} caption={platform ? `${LABELS.platform[platform]} only. Enquiries are matched to campaigns by utm_campaign.` : "All platforms. Enquiries are matched to campaigns by utm_campaign."} />

      <div className="tt-panels tt-panels-2">
        <TrendChart
          title={platform ? `${LABELS.platform[platform]} trend` : "Trends"}
          dates={series.dates}
          series={[
            { key: "spend", label: "Spend", values: spendSeries, format: money },
            ...(platform ? [] : [{ key: "clicks", label: "Clicks", values: series.clicks }, { key: "enquiries", label: "Enquiries", values: series.enquiries }]),
          ]}
        />
        <section className="tt-card">
          <div className="tt-panel-head">
            <h3 className="tt-h3">Benchmark tracking</h3>
            <span className="tt-pill">{money(report.benchmark)} / qualified</span>
          </div>
          <BenchmarkTracker counts={counts} rows={rows} />
        </section>
      </div>

      <section className="tt-card" id="campaigns">
        <div className="tt-panel-head">
          <h3 className="tt-h3">Campaigns and creatives</h3>
          <Link href="/settings" className="tt-link-quiet">
            Campaign matching in Settings →
          </Link>
        </div>
        <CampaignPerformance report={{ ...report, campaigns, totals: m }} currency={currency} />
      </section>

      <div className="tt-panels" aria-label="Platforms">
        {cardPlatforms.map((pl) => (
          <PlatformCard key={pl} platform={pl} data={data} before={before} series={series.spendByPlatform[pl] ?? []} dates={series.dates} money={money} />
        ))}
      </div>
    </div>
  );
}
