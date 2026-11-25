import Link from "next/link";
import { LABELS, PLATFORMS } from "@tuego/core";
import {
  BenchmarkTracker,
  CampaignStatusBadge,
  ChannelBars,
  FunnelChart,
  KpiStrip,
  LeadQualityList,
  SourceCard,
  TrendChart,
  formatInt,
  formatMoney,
  formatPct,
  pctChange,
  type Kpi,
} from "@tuego/ui";
import { getDb } from "@/db/client";
import { env } from "@/lib/env";
import { listRecentLeads } from "@/server/enquiries";
import { lastDays, loadDailySeries, loadDashboard, previousRange } from "@/server/reporting";
import { goalsFor } from "@/server/benchmark";
import { recentJobs } from "@/server/sync-service";
import { PeriodControls, PRESETS } from "@/components/PeriodControls";

export const metadata = { title: "Overview" };

const isDate = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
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

  // Ad metrics are paid campaigns only. Sessions, enquiries and qualified count every source; the hint shows
  // the part matched to a paid campaign by utm_campaign, so an unmatched tag never hides real activity.
  const u = report.unattributed;
  const pu = before.report.unattributed;
  const sessionsAll = sum(data.traffic.map((r) => r.sessions));
  const sessionsAllBefore = sum(before.traffic.map((r) => r.sessions));
  const qualifiedAll = t.qualifiedContacts + u.qualifiedContacts;
  const qualifiedAllBefore = p.qualifiedContacts + pu.qualifiedContacts;
  const kpis: Kpi[] = [
    { label: "Spend", value: money(t.spend), change: pctChange(t.spend, p.spend), lowerIsBetter: true, hint: "Paid ads" },
    { label: "Impressions", value: formatInt(t.impressions), change: pctChange(t.impressions, p.impressions), hint: "Paid ads" },
    { label: "Clicks", value: formatInt(t.clicks), change: pctChange(t.clicks, p.clicks), hint: `CTR ${formatPct(ctr(t.clicks, t.impressions))}` },
    { label: "Video views", value: formatInt(t.videoViews), change: pctChange(t.videoViews, p.videoViews), hint: "Paid ads" },
    { label: "Site sessions", value: formatInt(sessionsAll), change: pctChange(sessionsAll, sessionsAllBefore), hint: `${formatInt(t.sessions)} from matched campaigns` },
    { label: "Enquiries", value: formatInt(data.allEnquiries), change: pctChange(data.allEnquiries, before.allEnquiries), hint: `${formatInt(t.enquiries)} from matched campaigns` },
    { label: "Qualified", value: formatInt(qualifiedAll), change: pctChange(qualifiedAll, qualifiedAllBefore), hint: `${formatInt(t.qualifiedContacts)} from matched campaigns` },
    {
      label: "Cost / qualified",
      value: t.costPerQualified == null ? "—" : money(t.costPerQualified),
      change: pctChange(t.costPerQualified, p.costPerQualified),
      lowerIsBetter: true,
      alert: t.overBenchmark,
      hint: t.costPerQualified == null && t.spend > 0 ? `${money(t.spend)} spent, none qualified yet · target ${money(report.benchmark)}` : `Target ${money(report.benchmark)}`,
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

  const { counts: goalCounts, rows: goalRows } = goalsFor(report.campaigns, report.benchmark, money);
  const top = [...report.campaigns].sort((x, y) => y.spend - x.spend).slice(0, 5);
  const adsQuery = new URLSearchParams(custom ? { from: range.from, to: range.to } : { days: String(days) }).toString();

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Campaign performance</h1>
          <p className="muted">
            {shortDate(range.from)} – {shortDate(range.to)} · changes compare with {shortDate(prev.from)} – {shortDate(prev.to)} · UTC
          </p>
        </div>
        <PeriodControls basePath="/" days={days} custom={Boolean(custom)} range={range} lastSync={lastSync} keep={{ leads: tab }} />
      </div>

      {sp.synced && <p className="banner">Sync finished: {sp.synced.replace("of", " of ")} sources succeeded. Campaign status and figures are refreshed everywhere.</p>}
      {data.hasSampleData && (
        <p className="banner">
          <strong>Sample data.</strong> This period includes synthetic records from the seed script. Run <code>pnpm db:seed --clear</code> to remove
          them.
        </p>
      )}
      {data.currencies.length > 1 && <p className="banner banner-error">Spend comes in several currencies ({data.currencies.join(", ")}); totals add them as-is.</p>}

      <KpiStrip items={kpis} caption="Spend, impressions, clicks and views are paid ads. Sessions, enquiries and qualified count every source; the small text is the part matched to a paid campaign by utm_campaign. Qualified = unique contacts a reviewer marked qualified." />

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

      <div className="tt-panels tt-panels-2">
        <section className="tt-card" id="campaigns">
          <div className="tt-panel-head">
            <h3 className="tt-h3">Top campaigns</h3>
            <Link href={`/ads?${adsQuery}`} className="tt-link-quiet">
              All paid ads →
            </Link>
          </div>
          {top.length === 0 ? (
            <p className="tt-empty">No campaigns yet. Connect a platform in Settings and run a sync.</p>
          ) : (
            <div className="tt-table-wrap">
              <table className="tt-table tt-num-table">
                <thead>
                  <tr>
                    <th>Campaign</th>
                    <th>Spend</th>
                    <th>Clicks</th>
                    <th>Qualified</th>
                    <th>Cost / qualified</th>
                  </tr>
                </thead>
                <tbody>
                  {top.map((c) => (
                    <tr key={c.key} className={c.overBenchmark ? "tt-row-over" : undefined}>
                      <td>
                        <strong>{c.campaignName}</strong> <CampaignStatusBadge status={c.campaignStatus} />
                        <div className="tt-sub">{LABELS.platform[c.platform]}</div>
                      </td>
                      <td>{money(c.spend)}</td>
                      <td>{formatInt(c.clicks)}</td>
                      <td>{formatInt(c.qualifiedContacts)}</td>
                      <td>{c.costPerQualified == null ? (c.overBenchmark ? "None yet" : "—") : money(c.costPerQualified)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="tt-card">
          <div className="tt-panel-head">
            <h3 className="tt-h3">Benchmark tracking</h3>
            <span className="tt-pill">{money(report.benchmark)} / qualified</span>
          </div>
          <BenchmarkTracker counts={goalCounts} rows={goalRows} />
        </section>
      </div>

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
