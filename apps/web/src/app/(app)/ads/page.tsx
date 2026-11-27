import Link from "next/link";
import { LABELS, PLATFORMS, costPerQualified, isOverBenchmark, type CampaignPerformance as CampaignRow, type PerformanceMetrics } from "@tuego/core";
import { BenchmarkTracker, CampaignPerformance, KpiStrip, campaignState, TrendChart, formatInt, formatMoney, formatPct, pctChange, type Kpi } from "@tuego/ui";
import { brandDb } from "@/lib/brand";
import { env } from "@/lib/env";
import { getT } from "@/lib/i18n";
import { PeriodControls, PRESETS } from "@/components/PeriodControls";
import { PlatformCard } from "@/components/PlatformCard";
import { goalsFor } from "@/server/benchmark";
import { lastDays, loadDailySeries, loadDashboard, previousRange } from "@/server/reporting";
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

/** Totals of the campaigns on one tab. A contact who enquired through two campaigns counts in both. */
function sumMetrics(rows: CampaignRow[], benchmark: number): PerformanceMetrics {
  const keys = ["spend", "impressions", "clicks", "videoViews", "platformConversions", "sessions", "enquiries", "uniqueContacts", "qualifiedContacts"] as const;
  const m = { ...NO_DATA };
  for (const r of rows) for (const k of keys) m[k] += r[k];
  m.costPerQualified = costPerQualified(m.spend, m.qualifiedContacts);
  m.overBenchmark = isOverBenchmark(m.spend, m.qualifiedContacts, benchmark);
  return m;
}

/** The detail behind the Overview: every campaign and creative, by platform, with the period compared to the one before. */
export default async function PaidAdsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const { locale, t } = await getT();
  const days = PRESETS.find((d) => String(d) === sp.days) ?? 30;
  const custom = Boolean(isDate(sp.from) && isDate(sp.to));
  const range = custom ? { from: sp.from!, to: sp.to! } : lastDays(days);
  const prev = previousRange(range);

  const { db } = await brandDb();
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
  const { counts, rows } = goalsFor(campaigns, report.benchmark, money, t);
  const status = sp.status === "closed" ? "closed" : "open";
  const openCampaigns = campaigns.filter(isOpen);
  const closedCampaigns = campaigns.filter((c) => !isOpen(c));
  const tabCampaigns = status === "closed" ? closedCampaigns : openCampaigns;
  const shortDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(locale === "it" ? "it-IT" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const rangeQuery: Record<string, string> = custom ? { from: range.from, to: range.to } : { days: String(days) };
  const statusQuery: Record<string, string> = status === "closed" ? { status } : {};
  const tabHref = (pl: string | null) => `/ads?${new URLSearchParams({ ...rangeQuery, ...(pl ? { platform: pl } : {}), ...statusQuery })}`;
  const statusHref = (st: "open" | "closed") =>
    `/ads?${new URLSearchParams({ ...rangeQuery, ...(platform ? { platform } : {}), ...(st === "closed" ? { status: st } : {}) })}#campaigns`;

  const ctr = m.impressions ? m.clicks / m.impressions : null;
  const kpis: Kpi[] = [
    { label: t("Spend"), value: money(m.spend), change: pctChange(m.spend, b.spend), lowerIsBetter: true },
    { label: t("Impressions"), value: formatInt(m.impressions), change: pctChange(m.impressions, b.impressions) },
    { label: t("Clicks"), value: formatInt(m.clicks), change: pctChange(m.clicks, b.clicks), hint: t("CTR {pct}", { pct: formatPct(ctr) }) },
    { label: t("Video views"), value: formatInt(m.videoViews), change: pctChange(m.videoViews, b.videoViews) },
    {
      label: t("Platform conversions"),
      value: formatInt(Math.round(m.platformConversions)),
      change: pctChange(m.platformConversions, b.platformConversions),
      hint: t("As reported by the platform"),
    },
    { label: t("Enquiries"), value: formatInt(m.enquiries), change: pctChange(m.enquiries, b.enquiries), hint: t("{n} unique contacts", { n: formatInt(m.uniqueContacts) }) },
    { label: t("Qualified|count"), value: formatInt(m.qualifiedContacts), change: pctChange(m.qualifiedContacts, b.qualifiedContacts), hint: t("Unique contacts") },
    {
      label: t("Cost / qualified"),
      value: m.costPerQualified == null ? "—" : money(m.costPerQualified),
      change: pctChange(m.costPerQualified, b.costPerQualified),
      lowerIsBetter: true,
      alert: m.overBenchmark,
      hint: t("Benchmark {amount}", { amount: money(report.benchmark) }),
    },
  ];

  const synced = sp.synced?.match(/^(\d+)of(\d+)$/);
  const spendSeries = platform ? (series.spendByPlatform[platform] ?? series.dates.map(() => 0)) : series.spend;
  const cardPlatforms = platform ? [platform] : shownPlatforms;

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>{t("Paid ads")}</h1>
          <p className="muted">
            {t("{from} – {to} · changes compare with {prevFrom} – {prevTo} · UTC", {
              from: shortDate(range.from),
              to: shortDate(range.to),
              prevFrom: shortDate(prev.from),
              prevTo: shortDate(prev.to),
            })}
          </p>
        </div>
        <PeriodControls basePath="/ads" days={days} custom={custom} range={range} lastSync={lastSync} keep={{ ...(platform ? { platform } : {}), ...statusQuery }} t={t} locale={locale} />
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
          platform
            ? t("{platform} only. Enquiries are matched to campaigns by utm_campaign.", { platform: t(LABELS.platform[platform]) })
            : t("All platforms. Enquiries are matched to campaigns by utm_campaign.")
        }
        t={t}
      />

      <div className="tt-panels tt-panels-2">
        <TrendChart
          title={platform ? t("{platform} trend", { platform: t(LABELS.platform[platform]) }) : t("Trends")}
          dates={series.dates}
          series={[
            { key: "spend", label: t("Spend"), values: spendSeries, format: money },
            ...(platform
              ? []
              : [
                  { key: "clicks", label: t("Clicks"), values: series.clicks },
                  { key: "enquiries", label: t("Enquiries"), values: series.enquiries },
                ]),
          ]}
          t={t}
        />
        <section className="tt-card">
          <div className="tt-panel-head">
            <h3 className="tt-h3">{t("Benchmark tracking")}</h3>
            <span className="tt-pill">{t("{amount} / qualified", { amount: money(report.benchmark) })}</span>
          </div>
          <BenchmarkTracker counts={counts} rows={rows} t={t} />
        </section>
      </div>

      <section className="tt-card" id="campaigns">
        <div className="tt-panel-head">
          <h3 className="tt-h3">{t("Campaigns and creatives")}</h3>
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
          <CampaignPerformance report={{ ...report, campaigns: tabCampaigns, totals: sumMetrics(tabCampaigns, report.benchmark) }} currency={currency} t={t} />
        )}
      </section>

      <div className="tt-panels" aria-label={t("Platforms")}>
        {cardPlatforms.map((pl) => (
          <PlatformCard key={pl} platform={pl} data={data} before={before} series={series.spendByPlatform[pl] ?? []} dates={series.dates} money={money} locale={locale} t={t} />
        ))}
      </div>
    </div>
  );
}
