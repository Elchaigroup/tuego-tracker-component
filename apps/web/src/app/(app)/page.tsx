import Link from "next/link";
import { LABELS, PLATFORMS, type Platform } from "@tuego/core";
import {
  BenchmarkTracker,
  CampaignPerformance,
  ChannelBars,
  FunnelChart,
  KpiStrip,
  LeadQualityList,
  SourceCard,
  TrendChart,
  formatInt,
  formatMoney,
  formatDateTime,
  formatPct,
  pctChange,
  type GoalRow,
  type GoalState,
  type Kpi,
} from "@tuego/ui";
import { getDb } from "@/db/client";
import { env } from "@/lib/env";
import { listRecentLeads } from "@/server/enquiries";
import { lastDays, loadDailySeries, loadDashboard, previousRange } from "@/server/reporting";
import { recentJobs } from "@/server/sync-service";
import { syncAllAction } from "./settings/actions";

export const metadata = { title: "Overview" };

const isDate = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
const PRESETS = [7, 30, 90] as const;
const TABS = [
  { key: "review", label: "Needs review" },
  { key: "qualified", label: "Qualified" },
  { key: "all", label: "All leads" },
] as const;

type Search = { from?: string; to?: string; days?: string; leads?: string; synced?: string };

export default async function OverviewPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const days = PRESETS.find((d) => String(d) === sp.days) ?? 30;
  const preset = lastDays(days);
  const custom = isDate(sp.from) && isDate(sp.to);
  const range = custom ? { from: sp.from!, to: sp.to! } : preset;
  const prev = previousRange(range);
  const tab = TABS.find((t) => t.key === sp.leads)?.key ?? "review";

  const db = getDb();
  const [data, before, series, leads, jobs] = await Promise.all([
    loadDashboard(db, range),
    loadDashboard(db, prev),
    loadDailySeries(db, range),
    listRecentLeads(db, range, tab),
    recentJobs(db, 1),
  ]);
  const lastSync = jobs[0]?.finishedAt ?? jobs[0]?.startedAt ?? null;
  const { report } = data;
  const t = report.totals;
  const p = before.report.totals;
  const currency = data.currencies.length === 1 ? data.currencies[0]! : "USD";
  const money = (v: number) => formatMoney(v, currency);
  const ctr = (clicks: number, impressions: number) => (impressions ? clicks / impressions : null);
  const keep = (extra: Record<string, string>) => {
    const q = new URLSearchParams({ ...(custom ? { from: range.from, to: range.to } : { days: String(days) }), ...extra });
    return `/?${q}`;
  };

  const kpis: Kpi[] = [
    { label: "Spend", value: money(t.spend), change: pctChange(t.spend, p.spend), lowerIsBetter: true },
    { label: "Clicks", value: formatInt(t.clicks), change: pctChange(t.clicks, p.clicks), hint: `CTR ${formatPct(ctr(t.clicks, t.impressions))}` },
    { label: "Video views", value: formatInt(t.videoViews), change: pctChange(t.videoViews, p.videoViews) },
    ...(report.hasTraffic ? [{ label: "Site sessions", value: formatInt(t.sessions), change: pctChange(t.sessions, p.sessions), hint: "GA4, matched campaigns" } as Kpi] : []),
    { label: "Enquiries", value: formatInt(t.enquiries), change: pctChange(t.enquiries, p.enquiries), hint: `${formatInt(t.uniqueContacts)} unique contacts` },
    { label: "Qualified", value: formatInt(t.qualifiedContacts), change: pctChange(t.qualifiedContacts, p.qualifiedContacts), hint: "Unique contacts" },
    {
      label: "Cost / qualified",
      value: t.costPerQualified == null ? "—" : money(t.costPerQualified),
      change: pctChange(t.costPerQualified, p.costPerQualified),
      lowerIsBetter: true,
      alert: t.overBenchmark,
      hint: `Benchmark ${money(report.benchmark)}`,
    },
  ];

  const shortDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const last14 = <T,>(arr: T[]) => arr.slice(-14);
  const shownPlatforms = PLATFORMS.filter((pl) => env.platformEnabled(pl) || report.platforms[pl]);

  const funnel = [
    { label: "Impressions", value: t.impressions },
    { label: "Clicks", value: t.clicks },
    ...(report.hasTraffic ? [{ label: "Sessions", value: t.sessions }] : []),
    { label: "Enquiries", value: t.enquiries },
    { label: "Qualified", value: t.qualifiedContacts },
  ];
  const channelRows = shownPlatforms
    .map((pl) => ({ label: LABELS.platform[pl], value: report.platforms[pl]?.spend ?? 0, display: money(report.platforms[pl]?.spend ?? 0) }))
    .sort((a, b) => b.value - a.value);

  // Each campaign that has spent is on track (cost per qualified within the benchmark), at risk (nearing it, or
  // half the benchmark spent with nothing qualified yet) or off track (above it).
  const goalOf = (m: { spend: number; qualifiedContacts: number; costPerQualified: number | null; overBenchmark: boolean }): { state: GoalState; progress: number } => {
    const bench = report.benchmark;
    if (m.overBenchmark) return { state: "off", progress: 1 };
    if (m.costPerQualified == null) return { state: m.spend >= bench / 2 ? "risk" : "ok", progress: m.spend / bench };
    return { state: m.costPerQualified >= bench * 0.8 ? "risk" : "ok", progress: m.costPerQualified / bench };
  };
  const spending = report.campaigns.filter((c) => c.spend > 0);
  const goalCounts: Record<GoalState, number> = { ok: 0, risk: 0, off: 0 };
  const goalRows: GoalRow[] = spending.map((c) => {
    const g = goalOf(c);
    goalCounts[g.state] += 1;
    return {
      label: c.campaignName,
      state: g.state,
      progress: g.progress,
      current: c.costPerQualified == null ? `Spent ${money(c.spend)}, none qualified yet` : `${money(c.costPerQualified)} per qualified`,
      target: `Target ${money(report.benchmark)}`,
    };
  });

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Campaign performance</h1>
          <p className="muted">
            {shortDate(range.from)} – {shortDate(range.to)} · changes compare with {shortDate(prev.from)} – {shortDate(prev.to)} · UTC
          </p>
        </div>
        <div className="page-tools">
          <form method="get" className="range">
            <nav className="chips" aria-label="Period">
              {PRESETS.map((d) => (
                <Link key={d} href={`/?days=${d}&leads=${tab}`} aria-current={!custom && d === days ? "true" : undefined}>
                  {d}D
                </Link>
              ))}
            </nav>
            <input type="date" name="from" defaultValue={range.from} aria-label="From" />
            <input type="date" name="to" defaultValue={range.to} aria-label="To" />
            <input type="hidden" name="leads" value={tab} />
            <button className="tt-button" type="submit">
              Apply
            </button>
          </form>
          <form action={syncAllAction} className="range" title={lastSync ? `Last sync ${lastSync}` : "Never synced"}>
            <span className="muted">Last sync {lastSync ? formatDateTime(lastSync) : "never"}</span>
            <button className="tt-button tt-button-ghost" type="submit">
              Sync all now
            </button>
          </form>
        </div>
      </div>

      {sp.synced && <p className="banner">Sync finished: {sp.synced.replace("of", " of ")} sources succeeded. Campaign status and figures are refreshed everywhere.</p>}
      {data.hasSampleData && (
        <p className="banner">
          <strong>Sample data.</strong> This period includes synthetic records from the seed script. Run <code>pnpm db:seed --clear</code> to remove
          them.
        </p>
      )}
      {data.currencies.length > 1 && <p className="banner banner-error">Spend comes in several currencies ({data.currencies.join(", ")}); totals add them as-is.</p>}

      <KpiStrip items={kpis} caption="Paid campaigns matched by utm_campaign. Qualified = unique contacts a reviewer marked qualified." />

      <div className="tt-panels">
        <section className="tt-card">
          <div className="tt-panel-head">
            <h3 className="tt-h3">Funnel conversion</h3>
            <span className="tt-pill">{days}D</span>
          </div>
          <FunnelChart steps={funnel} />
        </section>

        <TrendChart
          title="Trends"
          dates={series.dates}
          series={[
            { key: "spend", label: "Spend", values: series.spend, format: money },
            ...(report.hasTraffic ? [{ key: "sessions", label: "Site sessions", values: series.sessions }] : []),
            { key: "enquiries", label: "Enquiries", values: series.enquiries },
          ]}
        />

        <section className="tt-card">
          <div className="tt-panel-head">
            <h3 className="tt-h3">Spend by channel</h3>
            <span className="tt-pill">{currency}</span>
          </div>
          <ChannelBars rows={channelRows} />
        </section>
      </div>

      <section className="tt-card" id="campaigns">
        <div className="tt-panel-head">
          <h3 className="tt-h3">Campaign insights</h3>
          <span className="tt-sub">by campaign and creative</span>
        </div>
        <CampaignPerformance report={report} currency={currency} />
      </section>

      <div className="tt-panels tt-panels-2">
        <LeadQualityList
          tabs={TABS.map((x) => ({ key: x.key, label: x.label, href: keep({ leads: x.key }), count: leads.counts[x.key], active: x.key === tab }))}
          leads={leads.leads}
          reviewHref={(l) => `/enquiries/${l.id}`}
          allHref="/enquiries"
          renderLink={(href, children, className) => (
            <Link href={href} className={className} scroll={false}>
              {children}
            </Link>
          )}
        />

        <section className="tt-card">
          <div className="tt-panel-head">
            <h3 className="tt-h3">Benchmark tracking</h3>
            <span className="tt-pill">{money(report.benchmark)} / qualified</span>
          </div>
          <BenchmarkTracker counts={goalCounts} rows={goalRows} />
        </section>
      </div>

      <div className="tt-panels" aria-label="Data sources">
        {shownPlatforms.map((pl) => (
          <PlatformCard key={pl} platform={pl} data={data} before={before} series={series.spendByPlatform[pl] ?? []} dates={series.dates} money={money} last14={last14} />
        ))}
        <SourceCard
          title="Google Analytics 4"
          badge={<span className="tt-pill">{days}D</span>}
          empty={data.traffic.length ? undefined : "No GA4 traffic yet. Add the service account in Settings."}
          headline={{ label: "Sessions", value: formatInt(sum(data.traffic.map((r) => r.sessions))), change: pctChange(sum(data.traffic.map((r) => r.sessions)), sum(before.traffic.map((r) => r.sessions))) }}
          ring={{
            value: ratio(sum(data.traffic.map((r) => r.engagedSessions)), sum(data.traffic.map((r) => r.sessions))),
            label: "engaged",
            caption: "Engagement rate",
          }}
          stats={[
            { label: "Engaged sessions", value: formatInt(sum(data.traffic.map((r) => r.engagedSessions))) },
            { label: "From paid campaigns", value: formatInt(t.sessions) },
            { label: "Key events", value: formatInt(sum(data.traffic.map((r) => r.keyEvents))) },
          ]}
          bars={{ title: "Daily sessions, last 14 days", values: last14(series.sessions), labels: last14(series.dates).map(shortDate) }}
        />
      </div>
    </div>
  );
}

function sum(values: number[]) {
  return values.reduce((a, b) => a + b, 0);
}

function ratio(a: number, b: number) {
  return b ? a / b : null;
}

function PlatformCard({
  platform,
  data,
  before,
  series,
  dates,
  money,
  last14,
}: {
  platform: Platform;
  data: Awaited<ReturnType<typeof loadDashboard>>;
  before: Awaited<ReturnType<typeof loadDashboard>>;
  series: number[];
  dates: string[];
  money: (v: number) => string;
  last14: <T>(arr: T[]) => T[];
}) {
  const m = data.report.platforms[platform];
  const b = before.report.platforms[platform];
  const shortDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const enabled = env.platformEnabled(platform);
  return (
    <SourceCard
      title={LABELS.platform[platform]}
      badge={!enabled ? <span className="tt-badge">Off</span> : undefined}
      empty={m ? undefined : enabled ? "No data synced for this period. Connect it in Settings." : "Switched off for this release."}
      headline={{ label: "Spend", value: m ? money(m.spend) : "—", change: pctChange(m?.spend ?? null, b?.spend ?? null), lowerIsBetter: true }}
      ring={m ? { value: ratio(m.qualifiedContacts, m.uniqueContacts), label: "qualified", caption: `${m.qualifiedContacts} of ${m.uniqueContacts} contacts` } : undefined}
      stats={
        m
          ? [
              { label: "Impressions", value: formatInt(m.impressions), change: pctChange(m.impressions, b?.impressions ?? null) },
              { label: "Clicks", value: formatInt(m.clicks), change: pctChange(m.clicks, b?.clicks ?? null) },
              { label: "CTR", value: formatPct(ratio(m.clicks, m.impressions)) },
              { label: "Video views", value: formatInt(m.videoViews) },
              { label: "Platform conversions", value: formatInt(Math.round(m.platformConversions)) },
              {
                label: "Cost / qualified",
                value: m.costPerQualified == null ? "—" : money(m.costPerQualified),
                change: pctChange(m.costPerQualified, b?.costPerQualified ?? null),
                lowerIsBetter: true,
              },
            ]
          : []
      }
      bars={m ? { title: "Daily spend, last 14 days", values: last14(series), labels: last14(dates).map(shortDate), format: money } : undefined}
    />
  );
}
