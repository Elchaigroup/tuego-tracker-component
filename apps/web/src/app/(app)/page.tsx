import { PLATFORMS } from "@tuego/core";
import { CampaignPerformance, ConnectorStatusCard, CostPerQualifiedEnquiryCard, SiteTrafficTable, StatCard, formatInt, formatMoney } from "@tuego/ui";
import { getDb } from "@/db/client";
import { listConnections, platformState } from "@/server/connections";
import { lastDays, loadDashboard } from "@/server/reporting";
import { recentJobs } from "@/server/sync-service";

export const metadata = { title: "Dashboard" };

const isDate = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const sp = await searchParams;
  const fallback = lastDays(30);
  const range = { from: isDate(sp.from) ?? fallback.from, to: isDate(sp.to) ?? fallback.to };
  const db = getDb();
  const [data, connections, jobs] = await Promise.all([loadDashboard(db, range), listConnections(db), recentJobs(db, 50)]);
  const { report } = data;
  const currency = data.currencies.length === 1 ? data.currencies[0]! : "USD";

  return (
    <div className="stack">
      <div>
        <h1>Campaign performance</h1>
        <form method="get" className="range">
          <label>
            From
            <input type="date" name="from" defaultValue={range.from} />
          </label>
          <label>
            To
            <input type="date" name="to" defaultValue={range.to} />
          </label>
          <button className="tt-button" type="submit">
            Update
          </button>
        </form>
        {data.hasSampleData && (
          <p className="banner">
            <strong>Sample data.</strong> This period includes synthetic records from the seed script. Run <code>pnpm db:seed --clear</code> to remove
            them.
          </p>
        )}
        {data.currencies.length > 1 && (
          <p className="banner banner-error">Spend comes in more than one currency ({data.currencies.join(", ")}); totals add them as-is.</p>
        )}
        {currency !== "USD" && data.currencies.length === 1 && (
          <p className="banner">Spend is in {currency}; the benchmark is compared in the same units as US$200.</p>
        )}
      </div>

      <div className="grid">
        <CostPerQualifiedEnquiryCard spend={report.totals.spend} qualifiedContacts={report.totals.qualifiedContacts} benchmark={report.benchmark} currency={currency} />
        <StatCard label="Spend" value={formatMoney(report.totals.spend, currency)} hint={`${formatInt(report.totals.impressions)} impressions · ${formatInt(report.totals.clicks)} clicks · ${formatInt(report.totals.videoViews)} video views · ${formatInt(report.totals.platformConversions)} platform conversions`} />
        <StatCard label="Site enquiries" value={formatInt(report.totals.enquiries)} hint={`${formatInt(data.allEnquiries)} including unattributed`} />
        <StatCard label="Unique contacts" value={formatInt(report.totals.uniqueContacts)} hint="From matched campaigns" />
        <StatCard label="Qualified unique contacts" value={formatInt(report.totals.qualifiedContacts)} />
        {report.hasTraffic && (
          <StatCard
            label="Site sessions (GA4)"
            value={formatInt(report.totals.sessions)}
            hint={`From matched campaigns · ${formatInt(report.totals.sessions + report.unattributed.sessions)} in total`}
          />
        )}
      </div>

      <section className="tt-card">
        <h3 className="tt-h3">By campaign and creative</h3>
        <CampaignPerformance report={report} currency={currency} />
      </section>

      <section className="tt-card">
        <h3 className="tt-h3">Website traffic (Google Analytics 4)</h3>
        <SiteTrafficTable rows={data.traffic} />
      </section>

      <div className="grid">
        {PLATFORMS.map((p) => {
          const c = connections.find((x) => x.platform === p) ?? null;
          const last = jobs.find((j) => (j.params as { platform?: string } | null)?.platform === p);
          return (
            <ConnectorStatusCard
              key={p}
              platform={p}
              state={platformState(p, c)}
              accountName={c?.accountName}
              accountId={c?.accountId}
              lastSync={last ? { status: last.status, finishedAt: last.finishedAt, error: last.error, insightRows: (last.result as { insightRows?: number } | null)?.insightRows } : null}
            />
          );
        })}
      </div>
    </div>
  );
}
