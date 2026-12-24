import { requireUser } from "@/lib/session";
import Link from "next/link";
import { LABELS, PLATFORMS } from "@tuego/core";
import {
  AdName,
  AdStatusBadge,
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
import { MarketingCards } from "@/components/hr/MarketingCards";
import { HrOverview } from "@/components/hr/HrOverview";
import { isHr } from "@/lib/hr";
import { brandDb } from "@/lib/brand";
import { env } from "@/lib/env";
import { getT } from "@/lib/i18n";
import { listRecentLeads } from "@/server/enquiries";
import { isEmptyPeriod, lastDays, loadDailySeries, loadDashboard, previousRange, recentComparison } from "@/server/reporting";
import { recentJobs } from "@/server/sync-service";
import { PeriodControls, PRESETS } from "@/components/PeriodControls";

export async function generateMetadata() {
  const { t } = await getT();
  return { title: t("Overview") };
}

const isDate = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
const TABS = [
  { key: "review", label: "Needs review" },
  { key: "qualified", label: "Qualified" },
  { key: "all", label: "All leads" },
] as const;

type Search = { from?: string; to?: string; days?: string; leads?: string; synced?: string };

export default async function OverviewPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireUser();
  const sp = await searchParams;
  if (isHr()) return <HrOverview search={sp} />;
  const days = PRESETS.find((d) => String(d) === sp.days) ?? 30;
  const preset = lastDays(days);
  const custom = isDate(sp.from) && isDate(sp.to);
  const range = custom ? { from: sp.from!, to: sp.to! } : preset;
  const prev = previousRange(range);
  const tab = TABS.find((x) => x.key === sp.leads)?.key ?? "review";
  const { locale, t } = await getT();

  const { db } = await brandDb();
  const [data, before, series, seriesBefore, leads, newest, jobs] = await Promise.all([
    loadDashboard(db, range, { includeUndeliveredAds: true }),
    loadDashboard(db, prev),
    loadDailySeries(db, range),
    loadDailySeries(db, prev),
    listRecentLeads(db, range, tab),
    listRecentLeads(db, range, "all", 1),
    recentJobs(db, 1),
  ]);
  const lastSync = jobs[0]?.finishedAt ?? jobs[0]?.startedAt ?? null;
  // The changes compare `now` with `then`: this period with the one before, or for a brand that has just started
  // (nothing before) its latest days with the days just before them.
  const recent = isEmptyPeriod(before) ? recentComparison(series) : null;
  const [now, then] = recent ? await Promise.all([loadDashboard(db, recent.current), loadDashboard(db, recent.previous)]) : [data, before];
  const { report } = data;
  const tot = report.totals;
  const n = now.report.totals;
  const p = then.report.totals;
  const currency = data.currencies.length === 1 ? data.currencies[0]! : "AED";
  const money = (v: number) => formatMoney(v, currency);
  const ctr = (clicks: number, impressions: number) => (impressions ? clicks / impressions : 0);
  const keep = (extra: Record<string, string>) => {
    const q = new URLSearchParams({ ...(custom ? { from: range.from, to: range.to } : { days: String(days) }), ...extra });
    return `/?${q}`;
  };

  // Ad metrics are paid campaigns only. Sessions, enquiries and qualified count every source; the hint shows
  // the part matched to a paid campaign by utm_campaign, so an unmatched tag never hides real activity.
  const u = report.unattributed;
  const pu = then.report.unattributed;
  const sessionsAll = sum(data.traffic.map((r) => r.sessions));
  const sessionsNow = sum(now.traffic.map((r) => r.sessions));
  const sessionsAllBefore = sum(then.traffic.map((r) => r.sessions));
  const qualifiedAll = tot.qualifiedContacts + u.qualifiedContacts;
  const qualifiedNow = n.qualifiedContacts + now.report.unattributed.qualifiedContacts;
  const qualifiedAllBefore = p.qualifiedContacts + pu.qualifiedContacts;
  const kpis: Kpi[] = [
    { label: t("Spend"), value: money(tot.spend), change: pctChange(n.spend, p.spend), lowerIsBetter: true, hint: t("Paid ads") },
    { label: t("Impressions"), value: formatInt(tot.impressions), change: pctChange(n.impressions, p.impressions), hint: t("Paid ads") },
    { label: t("Clicks"), value: formatInt(tot.clicks), change: pctChange(n.clicks, p.clicks), hint: t("CTR {pct}", { pct: formatPct(ctr(tot.clicks, tot.impressions)) }) },
    { label: t("Video views"), value: formatInt(tot.videoViews), change: pctChange(n.videoViews, p.videoViews), hint: t("Paid ads") },
    { label: t("Site sessions"), value: formatInt(report.hasTraffic ? sessionsAll : null), change: now.report.hasTraffic && then.report.hasTraffic ? pctChange(sessionsNow, sessionsAllBefore) : null, hint: t("{n} from matched campaigns", { n: formatInt(tot.measuredSessions) }) },
    {
      label: t("Enquiries"),
      value: formatInt(data.allEnquiries),
      change: pctChange(now.allEnquiries, then.allEnquiries),
      hint: [
        t("{n} from matched campaigns", { n: formatInt(tot.enquiries) }),
        // NFC: buyer requests arrive with a contact or as a record with the contact withheld; both are enquiries.
        ...(data.buyerRequests
          ? [t("Buyer requests {n} ({with} with contact, {withheld} contact withheld)", {
              n: formatInt(data.buyerRequests.total),
              with: formatInt(data.buyerRequests.withContact),
              withheld: formatInt(data.buyerRequests.contactWithheld),
            })]
          : []),
      ].join(" · "),
    },
    { label: t("Qualified|count"), value: formatInt(qualifiedAll), change: pctChange(qualifiedNow, qualifiedAllBefore), hint: t("{n} from matched campaigns", { n: formatInt(tot.qualifiedContacts) }) },
    {
      label: t("Cost / qualified"),
      value: tot.costPerQualified == null ? t("Not calculable") : money(tot.costPerQualified),
      change: pctChange(n.costPerQualified, p.costPerQualified),
      lowerIsBetter: true,
    },
  ];

  const shortDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(locale === "it" ? "it-IT" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const dayRange = (r: { from: string; to: string }) => (r.from === r.to ? shortDate(r.from) : `${shortDate(r.from)} – ${shortDate(r.to)}`);
  const last14 = <T,>(arr: T[]) => arr.slice(-14);
  const shownPlatforms = PLATFORMS.filter((pl) => env.platformEnabled(pl) || report.platforms[pl]);

  const funnel = [
    { label: t("Impressions"), value: tot.impressions },
    { label: t("Clicks"), value: tot.clicks },
    ...(report.hasTraffic ? [{ label: t("Sessions"), value: tot.sessions }] : []),
    { label: t("Enquiries"), value: tot.enquiries },
    { label: t("Qualified|count"), value: tot.qualifiedContacts },
  ];
  const channelRows = shownPlatforms
    .map((pl) => ({ label: t(LABELS.platform[pl]), value: report.platforms[pl]?.spend ?? 0, display: money(report.platforms[pl]?.spend ?? 0) }))
    .sort((a, b) => b.value - a.value);

  const top = [...report.campaigns].sort((x, y) => y.spend - x.spend).slice(0, 5);
  const synced = sp.synced?.match(/^(\d+)of(\d+)$/);
  const [sampleBefore, sampleAfter] = t("This period includes synthetic records from the seed script. Run {cmd} to remove them.").split("{cmd}");
  const adsQuery = new URLSearchParams(custom ? { from: range.from, to: range.to } : { days: String(days) }).toString();

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>{t("Campaign performance")}</h1>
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
          </p>
        </div>
        <PeriodControls basePath="/" days={days} custom={Boolean(custom)} range={range} lastSync={lastSync} keep={{ leads: tab }} t={t} locale={locale} />
      </div>

      {sp.synced && (
        <p className="banner">
          {synced
            ? t("Sync finished: {ok} of {total} sources succeeded. Campaign status and figures are refreshed everywhere.", { ok: synced[1]!, total: synced[2]! })
            : t("Sync finished: {n} sources succeeded. Campaign status and figures are refreshed everywhere.", { n: sp.synced })}
        </p>
      )}
      {data.hasSampleData && (
        <p className="banner">
          <strong>{t("Sample data.")}</strong> {sampleBefore}
          <code>pnpm db:seed --clear</code>
          {sampleAfter}
        </p>
      )}
      {data.currencies.length > 1 && <p className="banner banner-error">{t("Spend comes in several currencies ({list}); totals add them as-is.", { list: data.currencies.join(", ") })}</p>}

      <MarketingCards
        series={series}
        before={seriesBefore}
        paid={{ matched: tot.enquiries, all: data.allEnquiries }}
        leads={leads.counts}
        latest={newest.leads[0] ?? null}
        money={money}
        locale={locale}
        t={t}
      />

      <KpiStrip
        items={kpis}
        caption={t(
          "Spend, impressions, clicks and views are paid ads. Sessions, enquiries and qualified count every source; the small text is the part matched to a paid campaign by utm_campaign. Qualified = unique contacts a reviewer marked qualified.",
        )}
        t={t}
      />

      <div className="tt-panels">
        <section className="tt-card">
          <div className="tt-panel-head">
            <h3 className="tt-h3">{t("Funnel conversion")}</h3>
            <span className="tt-pill">{t("{n}D", { n: days })}</span>
          </div>
          <FunnelChart steps={funnel} t={t} />
        </section>

        <TrendChart
          title={t("Trends")}
          dates={series.dates}
          series={[
            { key: "spend", label: t("Spend"), values: series.spend, format: money },
            ...(report.hasTraffic ? [{ key: "sessions", label: t("Site sessions"), values: series.sessions }] : []),
            { key: "enquiries", label: t("Enquiries"), values: series.enquiries },
          ]}
          t={t}
        />

        <section className="tt-card">
          <div className="tt-panel-head">
            <h3 className="tt-h3">{t("Spend by channel")}</h3>
            <span className="tt-pill">{currency}</span>
          </div>
          <ChannelBars rows={channelRows} t={t} />
        </section>
      </div>

      <div className="tt-panels tt-panels-2">
        <section className="tt-card" id="campaigns">
          <div className="tt-panel-head">
            <h3 className="tt-h3">{t("Top campaigns")}</h3>
            <Link href={`/ads?${adsQuery}`} className="tt-link-quiet">
              {t("All paid ads →")}
            </Link>
          </div>
          {top.length === 0 ? (
            <p className="tt-empty">{t("No campaigns yet. Connect a platform in Settings and run a sync.")}</p>
          ) : (
            <div className="tt-table-wrap">
              <table className="tt-table tt-num-table">
                <thead>
                  <tr>
                    <th>{t("Campaign")}</th>
                    <th>{t("Spend")}</th>
                    <th>{t("Clicks")}</th>
                    <th>{t("Qualified|count")}</th>
                    <th>{t("Cost / qualified")}</th>
                  </tr>
                </thead>
                {top.map((c) => {
                  // Real ads only: not the campaign-level row or the bucket for unmatched tags.
                  const ads = c.creatives.filter((a) => a.creativeId);
                  return (
                    <tbody key={c.key} className="ov-campaign">
                      <tr>
                        <td>
                          <strong>{c.campaignName}</strong> <CampaignStatusBadge status={c.campaignStatus} t={t} />
                          <div className="tt-sub">
                            {t(LABELS.platform[c.platform])}
                            {ads.length > 0 && (
                              <>
                                {" · "}
                                <details className="ov-ads-toggle">
                                  <summary>{t(ads.length === 1 ? "{n} ad" : "{n} ads", { n: formatInt(ads.length) })}</summary>
                                </details>
                              </>
                            )}
                          </div>
                        </td>
                        <td>{money(c.spend)}</td>
                        <td>{formatInt(c.clicks)}</td>
                        <td>{formatInt(c.qualifiedContacts)}</td>
                        <td>{c.costPerQualified == null ? t("Not calculable") : money(c.costPerQualified)}</td>
                      </tr>
                      {ads.map((a) => (
                        <tr key={a.creativeId} className="tt-row-nested ov-ad-row">
                          <td>
                            <AdName name={<>{a.creativeName} <AdStatusBadge status={a.status} t={t} /></>} preview={a.preview} platform={c.platform} t={t} />
                          </td>
                          <td>{money(a.spend)}</td>
                          <td>{formatInt(a.clicks)}</td>
                          <td>{formatInt(a.qualifiedContacts)}</td>
                          <td>{a.costPerQualified == null ? t("Not calculable") : money(a.costPerQualified)}</td>
                        </tr>
                      ))}
                    </tbody>
                  );
                })}
              </table>
            </div>
          )}
        </section>

      </div>

      <div className="tt-panels tt-panels-2">
        <LeadQualityList
          tabs={TABS.map((x) => ({ key: x.key, label: t(x.label), href: keep({ leads: x.key }), count: leads.counts[x.key], active: x.key === tab }))}
          leads={leads.leads}
          reviewHref={(l) => `/enquiries/${l.id}`}
          allHref="/enquiries"
          renderLink={(href, children, className) => (
            <Link href={href} className={className} scroll={false}>
              {children}
            </Link>
          )}
          t={t}
        />

        <SourceCard
          title="Google Analytics 4"
          badge={<span className="tt-pill">{t("{n}D", { n: days })}</span>}
          empty={data.traffic.length ? undefined : t("No GA4 traffic yet. Add the service account in Settings.")}
          headline={{ label: t("Sessions"), value: formatInt(sum(data.traffic.map((r) => r.sessions))), change: pctChange(sessionsNow, sessionsAllBefore) }}
          ring={{
            value: ratio(sum(data.traffic.map((r) => r.engagedSessions)), sum(data.traffic.map((r) => r.sessions))),
            label: t("engaged"),
            caption: t("Engagement rate"),
          }}
          stats={[
            { label: t("Engaged sessions"), value: formatInt(sum(data.traffic.map((r) => r.engagedSessions))) },
            { label: t("From paid campaigns"), value: formatInt(tot.sessions) },
            { label: t("Key events"), value: formatInt(sum(data.traffic.map((r) => r.keyEvents))) },
          ]}
          bars={{ title: t("Daily sessions, last 14 days"), values: last14(series.sessions), labels: last14(series.dates).map(shortDate) }}
          t={t}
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
