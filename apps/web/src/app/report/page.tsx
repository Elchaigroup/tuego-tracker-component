import type { Metadata } from "next";
import type { ReactNode } from "react";
import { LABELS, type CampaignPerformance, type PerformanceMetrics } from "@tuego/core";
import { BrandLogo, campaignState, formatInt, formatMoney, formatPct, pctChange, translatorFor, type Locale, type Translate } from "@tuego/ui";
import { getDb } from "@/db/client";
import { getBrandId } from "@/lib/brand";
import { brandById, isBrandId, type Brand } from "@/lib/brands";
import { authorizeReport, parseReportParams } from "@/lib/report-access";
import { goalsFor } from "@/server/benchmark";
import { derive, loadReportData, type BreakdownDimension, type BreakdownRow, type ReportData, type ReportTotalsAllSources } from "@/server/report-data";
import { lastDays } from "@/server/reporting";
import { PrintButton } from "./PrintButton";
import "./report.css";

// The campaign performance report, designed for A4 paper. The PDF route opens this page in a headless browser
// with a short-lived signed link (exp + token); people can also open it signed in and print it themselves.
// Language comes from ?lang, not the UI cookie, so an Italian report can be exported while browsing in English.

export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;
type Props = { searchParams: Promise<SearchParams> };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

async function readParams(searchParams: Promise<SearchParams>) {
  const sp = await searchParams;
  const parsed = parseReportParams({ from: one(sp.from), to: one(sp.to), lang: one(sp.lang) }, () => lastDays(30));
  // ?brand from the export links (the headless browser has no cookie), else the brand picked in the header.
  const b = one(sp.brand);
  const brand = isBrandId(b) ? b : await getBrandId();
  return { ...parsed, brand, exp: one(sp.exp), token: one(sp.token) };
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { range, lang } = await readParams(searchParams);
  const t = translatorFor(lang);
  return { title: t("Campaign performance report {from} – {to}", { from: range.from, to: range.to }) };
}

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

const GA4_TOP = 30;
const NO_TAG = "(no campaign tag)";
const UNMATCHED = "(unmatched) ";

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const ratio = (a: number, b: number) => (b > 0 ? a / b : null);

/** Ratios for the all-sources totals; only the enquiry ones apply (there is no spend outside paid ads). */
const deriveAll = (a: ReportTotalsAllSources) =>
  derive({ spend: 0, impressions: 0, clicks: 0, videoViews: 0, enquiries: a.enquiries, uniqueContacts: a.uniqueContacts, qualifiedContacts: a.qualifiedContacts });

/** Timestamps from the database may arrive as Date or as Postgres text ("2026-11-26 03:00:12+00"). */
function parseTime(v: unknown): Date | null {
  if (v == null) return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  const s = String(v);
  let d = new Date(s);
  if (Number.isNaN(d.getTime())) d = new Date(s.replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00"));
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatters(data: ReportData, lang: Locale, t: Translate) {
  const intl = lang === "it" ? "it-IT" : "en-GB";
  return {
    money: (v: number | null | undefined) => formatMoney(v, data.currency),
    int: (v: number | null | undefined) => formatInt(v == null ? v : Math.round(v)),
    pct: (v: number | null | undefined) => formatPct(v),
    pct1: (v: number | null | undefined) => (v == null ? "—" : `${(v * 100).toFixed(1)}%`),
    date: (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(intl, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }),
    day: (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(intl, { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }),
    shortDay: (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(intl, { day: "numeric", month: "short", timeZone: "UTC" }),
    dateTime: (v: unknown) => {
      const d = parseTime(v);
      if (!d) return v == null ? t("never") : String(v);
      return `${d.toLocaleString(intl, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" })} UTC`;
    },
  };
}
type Fmt = ReturnType<typeof formatters>;

export default async function ReportPage({ searchParams }: Props) {
  const { range, lang, brand: brandId, exp, token } = await readParams(searchParams);
  await authorizeReport(range, lang, exp, token, brandId);
  const brand = brandById(brandId);
  const data = await loadReportData(getDb(brandId), range);
  const t = translatorFor(lang);
  const f = formatters(data, lang, t);

  return (
    <main className="report" lang={lang}>
      <div className="rp-toolbar">
        <PrintButton label={t("Print / save as PDF")} />
      </div>
      <div className="rp-sheet">
        {/* The page footer names the brand (report.css has TUEGO as the default). */}
        <style>{`@page { @bottom-left { content: ${JSON.stringify(brand.name.toUpperCase())}; } }`}</style>
        <Cover data={data} t={t} f={f} brand={brand} />
        <Summary data={data} t={t} f={f} />
        <Benchmark data={data} t={t} f={f} />
        <Funnel data={data} t={t} f={f} />
        <Platforms data={data} t={t} f={f} />
        <Campaigns data={data} t={t} f={f} />
        <Creatives data={data} t={t} f={f} />
        <Daily data={data} t={t} f={f} />
        <Traffic data={data} t={t} f={f} />
        <Quality data={data} t={t} f={f} />
        <Definitions data={data} t={t} f={f} />
      </div>
    </main>
  );
}

type SectionProps = { data: ReportData; t: Translate; f: Fmt };

// ---------- Shared bits ----------

function Section({ id, n, title, intro, children, breakBefore = true }: { id: string; n: number; title: string; intro?: ReactNode; children: ReactNode; breakBefore?: boolean }) {
  return (
    <section id={id} className={breakBefore ? "rp-section rp-break" : "rp-section"} aria-labelledby={`${id}-title`}>
      <header className="rp-section-head">
        <span className="rp-section-n">{String(n).padStart(2, "0")}</span>
        <h2 id={`${id}-title`}>{title}</h2>
        {intro && <p className="rp-intro">{intro}</p>}
      </header>
      {children}
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="rp-empty">{children}</p>;
}

/** Period-over-period change with an arrow. Green / red only where higher or lower is clearly better. */
function Change({ cur, prev, tone = "up" }: { cur: number | null; prev: number | null; tone?: "up" | "down" | "neutral" }) {
  const c = pctChange(cur, prev);
  if (c == null || !Number.isFinite(c)) return <span className="rp-change rp-flat">—</span>;
  const flat = Math.abs(c) < 0.0005;
  const good = tone === "down" ? c < 0 : c > 0;
  const cls = flat || tone === "neutral" ? "rp-flat" : good ? "rp-good" : "rp-bad";
  return (
    <span className={`rp-change ${cls}`}>
      {!flat && <span aria-hidden="true">{c > 0 ? "↑ " : "↓ "}</span>}
      {Math.abs(c * 100).toFixed(1)}%
    </span>
  );
}

function platformLabel(t: Translate, p: CampaignPerformance["platform"]) {
  return t(LABELS.platform[p]);
}

function campaignStatusLabel(t: Translate, status: string | null) {
  const labels = { active: t("Active|campaign"), paused: t("Paused|campaign"), ended: t("Ended|campaign"), unknown: t("Unknown|campaign") };
  return labels[campaignState(status)];
}

function CostPerQualified({ m, t, f }: { m: PerformanceMetrics; t: Translate; f: Fmt }) {
  if (m.costPerQualified == null) {
    if (m.spend <= 0) return <>—</>;
    return m.overBenchmark ? <span className="rp-bad-text">{t("None yet")} ↑</span> : <span className="rp-muted">{t("None yet")}</span>;
  }
  return m.overBenchmark ? (
    <span className="rp-bad-text" title={t("Above benchmark")}>
      {f.money(m.costPerQualified)} ↑
    </span>
  ) : (
    <>{f.money(m.costPerQualified)}</>
  );
}

// ---------- 1. Cover ----------

function Cover({ data, t, f, brand }: SectionProps & { brand: Brand }) {
  const sources: { key: string; label: string }[] = [
    { key: "linkedin", label: t(LABELS.platform.linkedin) },
    { key: "google_ads", label: t(LABELS.platform.google_ads) },
    { key: "meta", label: t(LABELS.platform.meta) },
    { key: "ga4", label: "Google Analytics 4" },
  ];
  return (
    <section className="rp-cover" aria-labelledby="rp-title">
      <div className="rp-brand">
        {brand.logo ? <img src={brand.logo} alt="" width={34} height={36} /> : <BrandLogo size={36} />}
        <span className="rp-brand-name">{brand.id === "tuego" ? "TUEGO" : brand.name}</span>
        <span className="rp-brand-sub">Tracker</span>
      </div>
      <h1 id="rp-title">{t("Campaign performance report")}</h1>
      <p className="rp-period">
        {f.date(data.range.from)} – {f.date(data.range.to)}
      </p>

      <dl className="rp-facts">
        <div>
          <dt>{t("Period")}</dt>
          <dd>
            {f.date(data.range.from)} – {f.date(data.range.to)}
          </dd>
        </div>
        <div>
          <dt>{t("Compared with")}</dt>
          <dd>
            {f.date(data.previousRange.from)} – {f.date(data.previousRange.to)}
          </dd>
        </div>
        <div>
          <dt>{t("Generated")}</dt>
          <dd>{f.dateTime(data.generatedAt)}</dd>
        </div>
        <div>
          <dt>{t("Currency")}</dt>
          <dd>{data.currency}</dd>
        </div>
        <div>
          <dt>{t("Benchmark")}</dt>
          <dd>{t("{amount} / qualified", { amount: f.money(data.benchmark) })}</dd>
        </div>
      </dl>

      <div className="rp-freshness">
        <h3>{t("Data freshness")}</h3>
        <p className="rp-muted">{t("Last successful sync per source.")}</p>
        <table className="rp-table rp-keep">
          <tbody>
            {sources.map((s) => (
              <tr key={s.key}>
                <th scope="row">{s.label}</th>
                <td className="rp-left">{data.lastSync[s.key] ? f.dateTime(data.lastSync[s.key]) : t("never")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <nav className="rp-contents" aria-labelledby="rp-contents-title">
        <h3 id="rp-contents-title">{t("Contents")}</h3>
        <ol>
          {[
            t("Executive summary"),
            t("Benchmark"),
            t("Funnel conversion"),
            t("By platform"),
            t("Campaigns"),
            t("Creatives"),
            t("Daily trend"),
            t("Site traffic (GA4)"),
            t("Enquiry quality"),
            t("Definitions and method"),
          ].map((title, i) => (
            <li key={title}>
              <span className="rp-section-n">{String(i + 1).padStart(2, "0")}</span> {title}
            </li>
          ))}
        </ol>
      </nav>

      {data.hasSampleData && (
        <p className="rp-notice">
          <strong>{t("Sample data.")}</strong> {t("This period includes synthetic sample records, so these figures are not real results.")}
        </p>
      )}
      {data.currencies.length > 1 && <p className="rp-notice">{t("Spend comes in several currencies ({list}); totals add them as-is.", { list: data.currencies.join(", ") })}</p>}
      <p className="rp-muted rp-small">{t("All dates and times are UTC. This report holds aggregates only, with no personal data.")}</p>
    </section>
  );
}

// ---------- 2. Executive summary ----------

interface KpiDef {
  label: string;
  scope: string;
  cur: number | null;
  prev: number | null;
  fmt: (v: number | null) => string;
  tone: "up" | "down" | "neutral";
  note?: ReactNode;
}

function Summary({ data, t, f }: SectionProps) {
  const tot = data.report.totals;
  const ptot = data.previousReport.totals;
  const d = derive(tot);
  const pd = derive(ptot);
  const a = data.all;
  const pa = data.previousAll;
  const da = deriveAll(a);
  const pda = deriveAll(pa);
  const paid = t("Paid ads");
  const all = t("All sources");
  const matched = t("Paid, matched");
  const bench = f.money(data.benchmark);

  const cpqNote =
    tot.costPerQualified == null ? (
      tot.spend > 0 ? (
        <span className={tot.overBenchmark ? "rp-bad-text" : "rp-muted"}>{t("Spent {amount}, none qualified yet", { amount: f.money(tot.spend) })}</span>
      ) : undefined
    ) : tot.overBenchmark ? (
      <span className="rp-bad-text">↑ {t("Above the {benchmark} benchmark", { benchmark: bench })}</span>
    ) : (
      <span className="rp-good-text">✓ {t("Within the {benchmark} benchmark", { benchmark: bench })}</span>
    );

  const kpis: KpiDef[] = [
    { label: t("Spend"), scope: paid, cur: tot.spend, prev: ptot.spend, fmt: f.money, tone: "neutral" },
    { label: t("Impressions"), scope: paid, cur: tot.impressions, prev: ptot.impressions, fmt: f.int, tone: "up" },
    { label: t("Clicks"), scope: paid, cur: tot.clicks, prev: ptot.clicks, fmt: f.int, tone: "up" },
    { label: t("CTR"), scope: paid, cur: d.ctr, prev: pd.ctr, fmt: f.pct, tone: "up" },
    { label: t("CPC"), scope: paid, cur: d.cpc, prev: pd.cpc, fmt: f.money, tone: "down" },
    { label: t("CPM"), scope: paid, cur: d.cpm, prev: pd.cpm, fmt: f.money, tone: "down" },
    { label: t("Video views"), scope: paid, cur: tot.videoViews, prev: ptot.videoViews, fmt: f.int, tone: "up" },
    { label: t("Cost per view"), scope: paid, cur: d.costPerView, prev: pd.costPerView, fmt: f.money, tone: "down" },
    { label: t("Site sessions"), scope: all, cur: a.sessions, prev: pa.sessions, fmt: f.int, tone: "up" },
    { label: t("Site sessions"), scope: matched, cur: tot.sessions, prev: ptot.sessions, fmt: f.int, tone: "up" },
    { label: t("Enquiries"), scope: all, cur: a.enquiries, prev: pa.enquiries, fmt: f.int, tone: "up" },
    { label: t("Enquiries"), scope: matched, cur: tot.enquiries, prev: ptot.enquiries, fmt: f.int, tone: "up" },
    { label: t("Unique contacts"), scope: all, cur: a.uniqueContacts, prev: pa.uniqueContacts, fmt: f.int, tone: "up" },
    { label: t("Qualified contacts"), scope: all, cur: a.qualifiedContacts, prev: pa.qualifiedContacts, fmt: f.int, tone: "up" },
    { label: t("Qualified contacts"), scope: matched, cur: tot.qualifiedContacts, prev: ptot.qualifiedContacts, fmt: f.int, tone: "up" },
    { label: t("Qualification rate"), scope: all, cur: da.qualificationRate, prev: pda.qualificationRate, fmt: f.pct1, tone: "up" },
    { label: t("Cost per enquiry"), scope: matched, cur: d.costPerEnquiry, prev: pd.costPerEnquiry, fmt: f.money, tone: "down" },
    { label: t("Cost per qualified enquiry"), scope: matched, cur: tot.costPerQualified, prev: ptot.costPerQualified, fmt: f.money, tone: "down", note: cpqNote },
    { label: t("Repeat contacts"), scope: all, cur: a.repeatContacts, prev: pa.repeatContacts, fmt: f.int, tone: "neutral" },
    { label: t("Platform conversions"), scope: t("As reported by the platform"), cur: tot.platformConversions, prev: ptot.platformConversions, fmt: f.int, tone: "up" },
  ];

  const items = findings(data, t, f);

  return (
    <Section
      id="summary"
      n={1}
      title={t("Executive summary")}
      intro={t("Each figure shows this period, the previous period of the same length and the change. Paid ads cover the ad platforms; all sources count every visit and enquiry; paid, matched is the part matched to a paid campaign by utm_campaign.")}
    >
      <div className="rp-kpis">
        {kpis.map((k, i) => (
          <div key={i} className="rp-kpi">
            <div className="rp-kpi-label">{k.label}</div>
            <div className="rp-kpi-scope">{k.scope}</div>
            <div className="rp-kpi-row">
              <span className="rp-kpi-value">{k.fmt(k.cur)}</span>
              <Change cur={k.cur} prev={k.prev} tone={k.tone} />
            </div>
            <div className="rp-kpi-prev">{t("Previous period: {value}", { value: k.fmt(k.prev) })}</div>
            {k.note && <div className="rp-kpi-note">{k.note}</div>}
          </div>
        ))}
      </div>

      <div className="rp-findings">
        <h3>{t("Key findings")}</h3>
        {items.length === 0 ? (
          <Empty>{t("No activity in this period yet.")}</Empty>
        ) : (
          <ol>
            {items.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
        )}
      </div>
    </Section>
  );
}

/** Plain sentences computed from the figures by simple rules, most important first. */
function findings(data: ReportData, t: Translate, f: Fmt): string[] {
  const out: string[] = [];
  const tot = data.report.totals;
  const ptot = data.previousReport.totals;
  const bench = f.money(data.benchmark);
  const spenders = data.report.campaigns.filter((c) => c.spend > 0).sort((x, y) => y.spend - x.spend);

  if (tot.spend > 0) {
    if (tot.costPerQualified == null) out.push(t("Paid campaigns spent {amount} with no qualified contact yet.", { amount: f.money(tot.spend) }));
    else
      out.push(
        tot.overBenchmark
          ? t("Overall cost per qualified contact on paid campaigns is {amount}, above the {benchmark} benchmark.", { amount: f.money(tot.costPerQualified), benchmark: bench })
          : t("Overall cost per qualified contact on paid campaigns is {amount}, within the {benchmark} benchmark.", { amount: f.money(tot.costPerQualified), benchmark: bench }),
      );
  }

  const top = spenders[0];
  if (top && tot.spend > 0)
    out.push(
      t("{campaign} ({platform}) had the most spend: {amount}, {share} of paid spend.", {
        campaign: top.campaignName,
        platform: platformLabel(t, top.platform),
        amount: f.money(top.spend),
        share: f.pct1(top.spend / tot.spend),
      }),
    );

  const best = spenders.filter((c) => c.costPerQualified != null).sort((x, y) => x.costPerQualified! - y.costPerQualified!)[0];
  if (best && spenders.length > 1)
    out.push(
      best.overBenchmark
        ? t("Lowest cost per qualified contact: {campaign} at {amount}, above the {benchmark} benchmark.", { campaign: best.campaignName, amount: f.money(best.costPerQualified), benchmark: bench })
        : t("Lowest cost per qualified contact: {campaign} at {amount}, within the {benchmark} benchmark.", { campaign: best.campaignName, amount: f.money(best.costPerQualified), benchmark: bench }),
    );

  const none = spenders.filter((c) => c.qualifiedContacts === 0);
  if (none.length === 1) out.push(t("{campaign} spent {amount} with no qualified contact yet.", { campaign: none[0]!.campaignName, amount: f.money(none[0]!.spend) }));
  else if (none.length > 1) out.push(t("{n} campaigns spent {amount} in total with no qualified contact yet.", { n: none.length, amount: f.money(sum(none.map((c) => c.spend))) }));

  const moves = [
    { metric: t("Spend"), cur: tot.spend, prev: ptot.spend, fmt: f.money },
    { metric: t("Clicks"), cur: tot.clicks, prev: ptot.clicks, fmt: f.int },
    { metric: t("Site sessions"), cur: data.all.sessions, prev: data.previousAll.sessions, fmt: f.int },
    { metric: t("Enquiries"), cur: data.all.enquiries, prev: data.previousAll.enquiries, fmt: f.int },
    { metric: t("Qualified contacts"), cur: data.all.qualifiedContacts, prev: data.previousAll.qualifiedContacts, fmt: f.int },
  ]
    .map((m) => ({ ...m, change: pctChange(m.cur, m.prev) }))
    .filter((m): m is typeof m & { change: number } => m.change != null && Number.isFinite(m.change) && Math.abs(m.change) >= 0.0005)
    .sort((x, y) => Math.abs(y.change) - Math.abs(x.change));
  const move = moves[0];
  if (move)
    out.push(
      t("Largest change against the previous period: {metric}, {change} ({prev} → {cur}).", {
        metric: move.metric,
        change: `${move.change > 0 ? "+" : "−"}${Math.abs(move.change * 100).toFixed(1)}%`,
        prev: move.fmt(move.prev),
        cur: move.fmt(move.cur),
      }),
    );

  const untagged = data.breakdowns.campaign.find((r) => r.key === NO_TAG)?.enquiries ?? 0;
  if (untagged > 0 && data.all.enquiries > 0)
    out.push(
      t("{share} of enquiries ({n} of {total}) carried no campaign tag, so they cannot be tied to a campaign.", {
        share: f.pct1(untagged / data.all.enquiries),
        n: f.int(untagged),
        total: f.int(data.all.enquiries),
      }),
    );

  const unmatched = sum(data.breakdowns.campaign.filter((r) => r.key.startsWith(UNMATCHED)).map((r) => r.enquiries));
  if (unmatched === 1) out.push(t("1 enquiry carried a campaign tag that matched no synced campaign."));
  else if (unmatched > 1) out.push(t("{n} enquiries carried a campaign tag that matched no synced campaign.", { n: f.int(unmatched) }));

  return out.slice(0, 5);
}

// ---------- 3. Benchmark ----------

function Benchmark({ data, t, f }: SectionProps) {
  const spenders = data.report.campaigns.filter((c) => c.spend > 0);
  const { counts, rows } = goalsFor(data.report.campaigns, data.benchmark, f.money, t);
  const stateLabel = { ok: `✓ ${t("On track")}`, risk: `! ${t("At risk")}`, off: `↑ ${t("Off track")}` };
  return (
    <Section id="benchmark" n={2} title={t("Benchmark")} intro={t("Target cost per qualified contact: {benchmark}.", { benchmark: f.money(data.benchmark) })}>
      <div className="rp-tiles rp-keep">
        <div className="rp-tile">
          <span className="rp-good-text">{stateLabel.ok}</span>
          <strong>{counts.ok}</strong>
        </div>
        <div className="rp-tile">
          <span>{stateLabel.risk}</span>
          <strong>{counts.risk}</strong>
        </div>
        <div className="rp-tile">
          <span className="rp-bad-text">{stateLabel.off}</span>
          <strong>{counts.off}</strong>
        </div>
      </div>
      <p className="rp-rules">
        {t(
          "On track: cost per qualified contact below 80% of the benchmark, or less than half the benchmark spent with no qualified contact yet. At risk: cost per qualified at 80% of the benchmark or more without going over it, or at least half the benchmark spent with no qualified contact yet. Off track: cost per qualified above the benchmark, or more than the benchmark spent with no qualified contact. Campaigns with no spend are left out.",
        )}
      </p>
      {rows.length === 0 ? (
        <Empty>{t("No campaign has spent yet.")}</Empty>
      ) : (
        <table className="rp-table">
          <thead>
            <tr>
              <th className="rp-left">{t("Campaign")}</th>
              <th className="rp-left">{t("Platform")}</th>
              <th>{t("Spend")}</th>
              <th>{t("Qualified|count")}</th>
              <th>{t("Cost / qualified")}</th>
              <th className="rp-left">{t("Status")}</th>
              <th className="rp-left">{t("Detail")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const c = spenders[i]!;
              return (
                <tr key={c.key}>
                  <td className="rp-name">{r.label}</td>
                  <td className="rp-left">{platformLabel(t, c.platform)}</td>
                  <td>{f.money(c.spend)}</td>
                  <td>{f.int(c.qualifiedContacts)}</td>
                  <td>
                    <CostPerQualified m={c} t={t} f={f} />
                  </td>
                  <td className={`rp-left rp-nowrap ${r.state === "ok" ? "rp-good-text" : r.state === "off" ? "rp-bad-text" : ""}`}>{stateLabel[r.state]}</td>
                  <td className="rp-left rp-muted">{r.current}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </Section>
  );
}

// ---------- 4. Funnel ----------

function Funnel({ data, t, f }: SectionProps) {
  const tot = data.report.totals;
  const steps = [
    { label: t("Impressions"), value: tot.impressions },
    { label: t("Clicks"), value: tot.clicks },
    ...(data.report.hasTraffic ? [{ label: t("Site sessions"), value: tot.sessions }] : []),
    { label: t("Enquiries"), value: tot.enquiries },
    { label: t("Qualified contacts"), value: tot.qualifiedContacts },
  ];
  const max = Math.max(...steps.map((s) => s.value), 0);
  return (
    <Section
      id="funnel"
      n={3}
      title={t("Funnel conversion")}
      intro={t("Paid campaigns only: sessions, enquiries and qualified contacts are the ones matched to a paid campaign by utm_campaign.")}
      breakBefore={false}
    >
      {max === 0 ? (
        <Empty>{t("No campaign data for this period.")}</Empty>
      ) : (
        <table className="rp-table rp-keep rp-funnel">
          <thead>
            <tr>
              <th className="rp-left">{t("Step")}</th>
              <th>{t("Count")}</th>
              <th>{t("From previous step")}</th>
              <th className="rp-left rp-bar-col" aria-hidden="true" />
            </tr>
          </thead>
          <tbody>
            {steps.map((s, i) => (
              <tr key={s.label}>
                <th scope="row" className="rp-left">
                  {s.label}
                </th>
                <td>{f.int(s.value)}</td>
                <td>{i === 0 ? "—" : f.pct(ratio(s.value, steps[i - 1]!.value))}</td>
                <td className="rp-left rp-bar-col">
                  <span className="rp-bar" style={{ width: `${Math.max(0.5, (s.value / max) * 100)}%` }} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {!data.report.hasTraffic && max > 0 && <p className="rp-caption">{t("No GA4 traffic for this period, so the sessions step is left out.")}</p>}
    </Section>
  );
}

// ---------- 5. Platforms ----------

function DeliveryHead({ t, first }: { t: Translate; first: string }) {
  return (
    <thead>
      <tr>
        <th className="rp-left">{first}</th>
        <th>{t("Spend")}</th>
        <th>{t("Impr.")}</th>
        <th>{t("Clicks")}</th>
        <th>{t("CTR")}</th>
        <th>{t("CPC")}</th>
        <th>{t("CPM")}</th>
        <th>{t("Video views")}</th>
        <th>{t("Cost / view")}</th>
        <th>{t("Platform conv.")}</th>
      </tr>
    </thead>
  );
}

function DeliveryCells({ m, f }: { m: PerformanceMetrics; f: Fmt }) {
  const d = derive(m);
  return (
    <>
      <td>{f.money(m.spend)}</td>
      <td>{f.int(m.impressions)}</td>
      <td>{f.int(m.clicks)}</td>
      <td>{f.pct(d.ctr)}</td>
      <td>{f.money(d.cpc)}</td>
      <td>{f.money(d.cpm)}</td>
      <td>{f.int(m.videoViews)}</td>
      <td>{f.money(d.costPerView)}</td>
      <td>{f.int(m.platformConversions)}</td>
    </>
  );
}

function OutcomeHead({ t, first }: { t: Translate; first: string }) {
  return (
    <thead>
      <tr>
        <th className="rp-left">{first}</th>
        <th>{t("Site sessions")}</th>
        <th>{t("Enquiries")}</th>
        <th>{t("Enquiry rate")}</th>
        <th>{t("Unique contacts")}</th>
        <th>{t("Qualified|count")}</th>
        <th>{t("Qualification rate")}</th>
        <th>{t("Cost / enquiry")}</th>
        <th>{t("Cost / qualified")}</th>
      </tr>
    </thead>
  );
}

function OutcomeCells({ m, t, f }: { m: PerformanceMetrics; t: Translate; f: Fmt }) {
  const d = derive(m);
  return (
    <>
      <td>{f.int(m.sessions)}</td>
      <td>{f.int(m.enquiries)}</td>
      <td>{f.pct1(d.enquiryRate)}</td>
      <td>{f.int(m.uniqueContacts)}</td>
      <td>{f.int(m.qualifiedContacts)}</td>
      <td>{f.pct1(d.qualificationRate)}</td>
      <td>{f.money(d.costPerEnquiry)}</td>
      <td>
        <CostPerQualified m={m} t={t} f={f} />
      </td>
    </>
  );
}

function Platforms({ data, t, f }: SectionProps) {
  const rows = data.platforms.map((p) => ({ p, m: data.report.platforms[p] ?? NO_DATA }));
  const tot = data.report.totals;
  return (
    <Section
      id="platforms"
      n={4}
      title={t("By platform")}
      intro={t("Sessions, enquiries and contacts are those matched to each platform's campaigns. A contact who came through several platforms counts once in the total.")}
    >
      {rows.length === 0 || data.report.campaigns.length === 0 ? (
        <Empty>{t("No campaign data for this period.")}</Empty>
      ) : (
        <>
          <h3>{t("Delivery")}</h3>
          <table className="rp-table rp-keep">
            <DeliveryHead t={t} first={t("Platform")} />
            <tbody>
              {rows.map(({ p, m }) => (
                <tr key={p}>
                  <th scope="row" className="rp-left">
                    {t(LABELS.platform[p])}
                  </th>
                  <DeliveryCells m={m} f={f} />
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" className="rp-left">
                  {t("Total (paid, matched)")}
                </th>
                <DeliveryCells m={tot} f={f} />
              </tr>
            </tfoot>
          </table>

          <h3>{t("Outcomes")}</h3>
          <table className="rp-table rp-keep">
            <OutcomeHead t={t} first={t("Platform")} />
            <tbody>
              {rows.map(({ p, m }) => (
                <tr key={p} className={m.overBenchmark ? "rp-row-over" : undefined}>
                  <th scope="row" className="rp-left">
                    {t(LABELS.platform[p])}
                  </th>
                  <OutcomeCells m={m} t={t} f={f} />
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" className="rp-left">
                  {t("Total (paid, matched)")}
                </th>
                <OutcomeCells m={tot} t={t} f={f} />
              </tr>
            </tfoot>
          </table>
          <p className="rp-caption">{t("↑ marks a cost per qualified contact above the {benchmark} benchmark.", { benchmark: f.money(data.benchmark) })}</p>
        </>
      )}
    </Section>
  );
}

// ---------- 6. Campaigns ----------

function Campaigns({ data, t, f }: SectionProps) {
  const campaigns = data.report.campaigns;
  const tot = data.report.totals;
  return (
    <Section id="campaigns" n={5} title={t("Campaigns")} intro={t("One row per synced campaign, by spend. Status is the platform's at the last sync.")}>
      {campaigns.length === 0 ? (
        <Empty>{t("No campaign data for this period.")}</Empty>
      ) : (
        <>
          <h3>{t("Delivery")}</h3>
          <table className="rp-table rp-wide">
            <DeliveryHead t={t} first={t("Campaign")} />
            <tbody>
              {campaigns.map((c) => (
                <tr key={c.key}>
                  <td className="rp-name">
                    <strong>{c.campaignName}</strong>
                    <div className="rp-sub">
                      {platformLabel(t, c.platform)} · {campaignStatusLabel(t, c.campaignStatus)} · utm_campaign: {c.utmCampaign || "—"}
                    </div>
                  </td>
                  <DeliveryCells m={c} f={f} />
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" className="rp-left">
                  {t("Total (paid, matched)")}
                </th>
                <DeliveryCells m={tot} f={f} />
              </tr>
            </tfoot>
          </table>

          <h3>{t("Outcomes")}</h3>
          <table className="rp-table rp-wide">
            <OutcomeHead t={t} first={t("Campaign")} />
            <tbody>
              {campaigns.map((c) => (
                <tr key={c.key} className={c.overBenchmark ? "rp-row-over" : undefined}>
                  <td className="rp-name">
                    <strong>{c.campaignName}</strong>
                    <div className="rp-sub">{platformLabel(t, c.platform)}</div>
                  </td>
                  <OutcomeCells m={c} t={t} f={f} />
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" className="rp-left">
                  {t("Total (paid, matched)")}
                </th>
                <OutcomeCells m={tot} t={t} f={f} />
              </tr>
            </tfoot>
          </table>
          <p className="rp-caption">{t("↑ marks a cost per qualified contact above the {benchmark} benchmark.", { benchmark: f.money(data.benchmark) })}</p>
          {data.report.unattributed.enquiries > 0 && (
            <p className="rp-caption">
              {t(
                data.report.unattributed.enquiries === 1
                  ? "{n} enquiry ({q} qualified) did not match a synced campaign and is not in these rows."
                  : "{n} enquiries ({q} qualified) did not match a synced campaign and are not in these rows.",
                { n: f.int(data.report.unattributed.enquiries), q: f.int(data.report.unattributed.qualifiedContacts) },
              )}
            </p>
          )}
        </>
      )}
    </Section>
  );
}

// ---------- 7. Creatives ----------

function creativeName(t: Translate, name: string) {
  if (name === "(no matching creative)") return t("(no matching creative)");
  if (name === "(campaign level)") return t("(campaign level)");
  return name;
}

function Creatives({ data, t, f }: SectionProps) {
  const campaigns = data.report.campaigns.filter((c) => c.creatives.length > 0);
  return (
    <Section
      id="creatives"
      n={6}
      title={t("Creatives")}
      intro={t("Each campaign's creatives, by spend. Enquiries are matched to a creative by utm_content; those matched to the campaign but to none of its creatives are listed as (no matching creative).")}
    >
      {campaigns.length === 0 ? (
        <Empty>{t("No creatives in this period.")}</Empty>
      ) : (
        campaigns.map((c) => (
          <div key={c.key} className="rp-group">
            <h3 className="rp-group-title">
              {c.campaignName} <span className="rp-sub">· {platformLabel(t, c.platform)}</span>
            </h3>
            <table className="rp-table rp-wide">
              <thead>
                <tr>
                  <th className="rp-left">{t("Creative")}</th>
                  <th>{t("Spend")}</th>
                  <th>{t("Impr.")}</th>
                  <th>{t("Clicks")}</th>
                  <th>{t("CTR")}</th>
                  <th>{t("Video views")}</th>
                  <th>{t("Enquiries")}</th>
                  <th>{t("Qualified|count")}</th>
                  <th>{t("Cost / qualified")}</th>
                </tr>
              </thead>
              <tbody>
                {c.creatives.map((cr, i) => (
                  <tr key={`${cr.creativeId ?? "none"}-${i}`} className={cr.overBenchmark ? "rp-row-over" : undefined}>
                    <td className="rp-name">
                      {creativeName(t, cr.creativeName)}
                      {cr.utmContent && <div className="rp-sub">utm_content: {cr.utmContent}</div>}
                    </td>
                    <td>{f.money(cr.spend)}</td>
                    <td>{f.int(cr.impressions)}</td>
                    <td>{f.int(cr.clicks)}</td>
                    <td>{f.pct(derive(cr).ctr)}</td>
                    <td>{f.int(cr.videoViews)}</td>
                    <td>{f.int(cr.enquiries)}</td>
                    <td>{f.int(cr.qualifiedContacts)}</td>
                    <td>
                      <CostPerQualified m={cr} t={t} f={f} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))
      )}
    </Section>
  );
}

// ---------- 8. Daily trend ----------

function DailyChart({ data, t, f }: SectionProps) {
  const { dates, spend, enquiries } = data.daily;
  const W = 720;
  const H = 210;
  const L = 64;
  const R = 40;
  const T = 12;
  const B = 26;
  const pw = W - L - R;
  const ph = H - T - B;
  const n = dates.length;
  const spendMax = Math.max(...spend, 0);
  const enqMax = Math.max(...enquiries, 0);
  const sy = (v: number) => T + ph - (spendMax > 0 ? (v / spendMax) * ph : 0);
  const ey = (v: number) => T + ph - (enqMax > 0 ? (v / enqMax) * ph : 0);
  const step = pw / Math.max(n, 1);
  const bw = Math.max(1, step * 0.7);
  const cx = (i: number) => L + step * i + step / 2;
  const line = enquiries.map((v, i) => `${i === 0 ? "M" : "L"}${cx(i).toFixed(1)},${ey(v).toFixed(1)}`).join(" ");
  const ticks = n > 1 ? [...new Set([0, Math.floor((n - 1) / 2), n - 1])] : [0];

  return (
    <figure className="rp-chart rp-keep">
      <figcaption className="rp-legend">
        <span>
          <i className="rp-key rp-key-bar" /> {t("Spend")} ({data.currency}, {t("left axis")})
        </span>
        <span>
          <i className="rp-key rp-key-line" /> {t("Enquiries")} ({t("all sources")}, {t("right axis")})
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t("Daily spend and enquiries")} width="100%">
        {[0, 0.5, 1].map((g) => (
          <line key={g} x1={L} x2={W - R} y1={T + ph * (1 - g)} y2={T + ph * (1 - g)} className="rp-grid" />
        ))}
        {spend.map((v, i) => (v > 0 ? <rect key={i} x={cx(i) - bw / 2} y={sy(v)} width={bw} height={T + ph - sy(v)} className="rp-svg-bar" /> : null))}
        {n > 0 && <path d={line} className="rp-svg-line" />}
        {n <= 62 && enquiries.map((v, i) => <circle key={i} cx={cx(i)} cy={ey(v)} r={1.8} className="rp-svg-dot" />)}
        <text x={L - 6} y={T + 4} textAnchor="end" className="rp-svg-text">
          {f.money(spendMax)}
        </text>
        <text x={L - 6} y={T + ph} textAnchor="end" className="rp-svg-text">
          0
        </text>
        <text x={W - R + 6} y={T + 4} className="rp-svg-text">
          {f.int(enqMax)}
        </text>
        <text x={W - R + 6} y={T + ph} className="rp-svg-text">
          0
        </text>
        {ticks.map((i) => (
          <text key={i} x={cx(i)} y={H - 8} textAnchor={i === 0 && n > 1 ? "start" : i === n - 1 && n > 1 ? "end" : "middle"} className="rp-svg-text">
            {f.shortDay(dates[i]!)}
          </text>
        ))}
      </svg>
    </figure>
  );
}

function Daily({ data, t, f }: SectionProps) {
  const s = data.daily;
  const any = sum(s.spend) + sum(s.impressions) + sum(s.clicks) + sum(s.sessions) + sum(s.enquiries) > 0;
  return (
    <Section
      id="daily"
      n={7}
      title={t("Daily trend")}
      intro={t("Spend, impressions and clicks are paid ads. Site sessions and enquiries count every source. Every day of the period is listed.")}
    >
      {!any ? (
        <Empty>{t("No activity in this period yet.")}</Empty>
      ) : (
        <>
          <DailyChart data={data} t={t} f={f} />
          <table className="rp-table rp-daily">
            <thead>
              <tr>
                <th className="rp-left">{t("Date")}</th>
                <th>{t("Spend")}</th>
                <th>{t("Impressions")}</th>
                <th>{t("Clicks")}</th>
                <th>{t("Site sessions")}</th>
                <th>{t("Enquiries")}</th>
              </tr>
            </thead>
            <tbody>
              {s.dates.map((d, i) => (
                <tr key={d}>
                  <td className="rp-left rp-nowrap">{f.day(d)}</td>
                  <td>{f.money(s.spend[i]!)}</td>
                  <td>{f.int(s.impressions[i]!)}</td>
                  <td>{f.int(s.clicks[i]!)}</td>
                  <td>{f.int(s.sessions[i]!)}</td>
                  <td>{f.int(s.enquiries[i]!)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" className="rp-left">
                  {t("Total")}
                </th>
                <td>{f.money(sum(s.spend))}</td>
                <td>{f.int(sum(s.impressions))}</td>
                <td>{f.int(sum(s.clicks))}</td>
                <td>{f.int(sum(s.sessions))}</td>
                <td>{f.int(sum(s.enquiries))}</td>
              </tr>
            </tfoot>
          </table>
        </>
      )}
    </Section>
  );
}

// ---------- 9. Site traffic ----------

function Traffic({ data, t, f }: SectionProps) {
  const rows = data.traffic;
  const top = rows.slice(0, GA4_TOP);
  const rest = rows.slice(GA4_TOP);
  const a = data.all;
  const pa = data.previousAll;
  const restOf = (k: "sessions" | "engagedSessions" | "totalUsers" | "keyEvents") => sum(rest.map((r) => r[k]));
  const cards = [
    { label: t("Sessions"), cur: a.sessions, prev: pa.sessions, fmt: f.int },
    { label: t("Engaged sessions"), cur: a.engagedSessions, prev: pa.engagedSessions, fmt: f.int },
    { label: t("Engagement rate"), cur: ratio(a.engagedSessions, a.sessions), prev: ratio(pa.engagedSessions, pa.sessions), fmt: f.pct1 },
    { label: t("Key events"), cur: a.keyEvents, prev: pa.keyEvents, fmt: f.int },
  ];
  return (
    <Section
      id="traffic"
      n={8}
      title={t("Site traffic (GA4)")}
      intro={t("Google Analytics 4 sessions from every source, by campaign, source and medium. The top {n} rows by sessions are listed; the rest are summed on one line.", { n: GA4_TOP })}
    >
      {rows.length === 0 ? (
        <Empty>{t("No GA4 traffic for this period.")}</Empty>
      ) : (
        <>
          <div className="rp-kpis rp-kpis-4 rp-keep">
            {cards.map((k) => (
              <div key={k.label} className="rp-kpi">
                <div className="rp-kpi-label">{k.label}</div>
                <div className="rp-kpi-row">
                  <span className="rp-kpi-value">{k.fmt(k.cur)}</span>
                  <Change cur={k.cur} prev={k.prev} />
                </div>
                <div className="rp-kpi-prev">{t("Previous period: {value}", { value: k.fmt(k.prev) })}</div>
              </div>
            ))}
          </div>
          <table className="rp-table rp-traffic">
            <thead>
              <tr>
                <th className="rp-left">{t("Campaign · source / medium")}</th>
                <th>{t("Sessions")}</th>
                <th>{t("Engaged sessions")}</th>
                <th>{t("Engagement rate")}</th>
                <th>{t("Users")}</th>
                <th>{t("Key events")}</th>
              </tr>
            </thead>
            <tbody>
              {top.map((r, i) => (
                <tr key={i}>
                  <td className="rp-name">
                    {r.utmCampaign || t("(none)")}
                    <div className="rp-sub">
                      {r.utmSource || t("(direct)")} / {r.utmMedium || t("(none)")}
                    </div>
                  </td>
                  <td>{f.int(r.sessions)}</td>
                  <td>{f.int(r.engagedSessions)}</td>
                  <td>{f.pct1(ratio(r.engagedSessions, r.sessions))}</td>
                  <td>{f.int(r.totalUsers)}</td>
                  <td>{f.int(r.keyEvents)}</td>
                </tr>
              ))}
              {rest.length > 0 && (
                <tr className="rp-rest">
                  <td className="rp-name">{t("{n} other rows", { n: f.int(rest.length) })}</td>
                  <td>{f.int(restOf("sessions"))}</td>
                  <td>{f.int(restOf("engagedSessions"))}</td>
                  <td>{f.pct1(ratio(restOf("engagedSessions"), restOf("sessions")))}</td>
                  <td>{f.int(restOf("totalUsers"))}</td>
                  <td>{f.int(restOf("keyEvents"))}</td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" className="rp-left">
                  {t("Total")}
                </th>
                <td>{f.int(a.sessions)}</td>
                <td>{f.int(a.engagedSessions)}</td>
                <td>{f.pct1(ratio(a.engagedSessions, a.sessions))}</td>
                <td>{f.int(sum(rows.map((r) => r.totalUsers)))}</td>
                <td>{f.int(a.keyEvents)}</td>
              </tr>
            </tfoot>
          </table>
          <p className="rp-caption">{t("Users are summed per day, so a person who visits on several days is counted more than once.")}</p>
        </>
      )}
    </Section>
  );
}

// ---------- 10. Enquiry quality ----------

function Quality({ data, t, f }: SectionProps) {
  const fromLabels = (group: Record<string, string>) => (k: string) => (k in group ? t(group[k]!) : k || t("(none)"));
  const asIs = (k: string) => k || t("(none)");
  const dims: { key: BreakdownDimension; title: string; label: (k: string) => string; long?: boolean }[] = [
    { key: "status", title: t("Status"), label: fromLabels(LABELS.status) },
    { key: "workflow", title: t("Workflow"), label: fromLabels(LABELS.workflow) },
    { key: "companySize", title: t("Company size"), label: asIs },
    { key: "city", title: t("City"), label: fromLabels(LABELS.city) },
    { key: "decisionRole", title: t("Role in the decision"), label: fromLabels(LABELS.decisionRole) },
    { key: "workflowFit", title: t("Workflow fit"), label: fromLabels(LABELS.workflowFit) },
    { key: "source", title: t("Source"), label: (k) => (k === "(direct)" ? t("(direct)") : asIs(k)), long: true },
    {
      key: "campaign",
      title: t("Campaign"),
      label: (k) => (k === NO_TAG ? t("(no campaign tag)") : k.startsWith(UNMATCHED) ? t("(unmatched) {tag}", { tag: k.slice(UNMATCHED.length) }) : asIs(k)),
      long: true,
    },
  ];
  const total = data.all.enquiries;
  return (
    <Section
      id="quality"
      n={9}
      title={t("Enquiry quality")}
      intro={t("Every source. Qualification rate = qualified contacts ÷ unique contacts. A contact with several enquiries can appear in more than one row, so contacts do not add up across rows.")}
    >
      {total === 0 ? (
        <Empty>{t("No enquiries in this period.")}</Empty>
      ) : (
        <div>
          {dims.map((dim) => (
            <div key={dim.key} className={dim.long ? "rp-dim" : "rp-dim rp-keep"}>
              <h3>{dim.title}</h3>
              <BreakdownTable rows={data.breakdowns[dim.key]} title={dim.title} label={dim.label} total={total} t={t} f={f} />
            </div>
          ))}
        </div>
      )}
    </Section>
  );
}

function BreakdownTable({ rows, title, label, total, t, f }: { rows: BreakdownRow[]; title: string; label: (k: string) => string; total: number; t: Translate; f: Fmt }) {
  if (rows.length === 0) return <Empty>{t("No enquiries in this period.")}</Empty>;
  return (
    <table className="rp-table rp-keep">
      <thead>
        <tr>
          <th className="rp-left">{title}</th>
          <th>{t("Enquiries")}</th>
          <th>{t("Share")}</th>
          <th>{t("Unique contacts")}</th>
          <th>{t("Qualified|count")}</th>
          <th>{t("Qualification rate")}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key}>
            <td className="rp-name">{label(r.key)}</td>
            <td>{f.int(r.enquiries)}</td>
            <td>{f.pct1(ratio(r.enquiries, total))}</td>
            <td>{f.int(r.uniqueContacts)}</td>
            <td>{f.int(r.qualifiedContacts)}</td>
            <td>{f.pct1(ratio(r.qualifiedContacts, r.uniqueContacts))}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ---------- 11. Definitions ----------

function Definitions({ data, t, f }: SectionProps) {
  const items: [string, string][] = [
    [t("Spend"), t("Ad spend as reported by each platform for the period, in {currency}.", { currency: data.currency })],
    [t("CTR"), t("Clicks ÷ impressions.")],
    [t("CPC"), t("Spend ÷ clicks.")],
    [t("CPM"), t("Spend ÷ impressions × 1,000.")],
    [t("Cost per view"), t("Spend ÷ video views.")],
    [t("Cost per enquiry"), t("Spend ÷ enquiries matched to paid campaigns.")],
    [t("Enquiry rate"), t("Enquiries ÷ clicks.")],
    [t("Qualified contacts"), t("Unique contacts a reviewer marked qualified. One contact counts once, however many enquiries they send.")],
    [t("Cost per qualified enquiry"), t("Spend ÷ unique qualified contacts, compared with the {benchmark} benchmark.", { benchmark: f.money(data.benchmark) })],
    [t("Qualification rate"), t("Qualified contacts ÷ unique contacts.")],
    [t("Repeat contacts"), t("Contacts with an enquiry flagged as a repeat of an earlier one.")],
    [
      t("Matching"),
      t(
        "Enquiries and GA4 sessions are matched to a campaign by utm_campaign and to a creative by utm_content. A campaign matches the tags its ads use (read automatically from their landing URLs at every sync), its platform ID or its name, case-insensitive, or an override tag set in Settings.",
      ),
    ],
    [
      t("Paid and all sources"),
      t(
        "Paid figures (spend, impressions, clicks, views and anything marked paid, matched) cover paid campaigns only. Figures marked all sources count every visit and enquiry, including organic, direct and untagged ones.",
      ),
    ],
    [t("Dates and times"), t("All dates and times are UTC. The comparison period has the same number of days and ends the day before this period starts.")],
    ["Google Analytics 4", t("Sessions, engaged sessions and key events come from Google Analytics 4. Users are summed per day, so a person who visits on several days is counted more than once.")],
    [t("Platform conversions"), t("As reported by each platform, under its own attribution rules. They are not used in any cost per enquiry or per qualified contact.")],
    [t("Exclusions"), t("Test enquiries (from preview deployments and test origins) and spam are left out of every figure.")],
    [t("Privacy"), t("This report holds aggregates only: no names, emails, phone numbers or free text from enquiries.")],
  ];
  return (
    <Section id="definitions" n={10} title={t("Definitions and method")}>
      <dl className="rp-defs">
        {items.map(([term, text]) => (
          <div key={term} className="rp-def">
            <dt>{term}</dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}
