import Link from "next/link";
import { ChannelBars, clampRange, DateRangeInputs, englishT, formatInt, formatMoney, FunnelChart, KpiStrip, pctChange, TrendChart, type Kpi } from "@tuego/ui";
import { getDb } from "@/db/client";
import { hrApplicants, hrVisits } from "@/db/hr-schema";
import { ago, dubaiDay, fmtDate, SOURCE_LABEL } from "@/lib/hr";
import { listConnections } from "@/server/connections";
import { listApplicants } from "@/server/hr/applicants";
import { listJobs } from "@/server/hr/jobs";
import { dailyCounts, lastDubaiDays, loadResults, statusCounts, type ResultRow } from "@/server/hr/results";
import { previousRange } from "@/server/reporting";
import { steps } from "./MarketingCards";
import { Avatar, Card, change, Chip, DotNumber, Empty, HrIcon, LineChart, StatusPill } from "./ui";

const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
const pct = (n: number, of: number) => (of ? Math.round((n / of) * 100) : 0);
const short = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const money = (n: number) => formatMoney(n, "AED");
const isDate = (v?: string) => Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)));
const PRESETS = [7, 30, 90];
const MAX_DAYS = 366;

function daysOf(range: { from: string; to: string }): string[] {
  const out: string[] = [];
  for (let t = Date.parse(`${range.from}T00:00:00Z`); t <= Date.parse(`${range.to}T00:00:00Z`) && out.length < MAX_DAYS; t += 86_400_000) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

export interface HrOverviewSearch {
  days?: string;
  from?: string;
  to?: string;
}

type Totals = Record<"impressions" | "clicks" | "visitors" | "visits" | "started" | "applicants" | "shortlisted" | "hired", number>;
const totalsOf = (rows: ResultRow[]): Totals =>
  rows.reduce<Totals>(
    (t, r) => {
      for (const k of Object.keys(t) as (keyof Totals)[]) t[k] += r[k];
      return t;
    },
    { impressions: 0, clicks: 0, visitors: 0, visits: 0, started: 0, applicants: 0, shortlisted: 0, hired: 0 },
  );

/** The HR dashboard: how many people saw an ad, clicked, came, started, applied and were hired, and from where. */
export async function HrOverview({ search }: { search: HrOverviewSearch }) {
  const db = getDb();
  const today = dubaiDay();
  const custom = isDate(search.from) && isDate(search.to);
  // The start is today at the latest, the end the start or later and not after today.
  const picked = custom ? clampRange(search.from! > today ? today : search.from!, search.to! > today ? today : search.to!, today) : null;
  const wanted = PRESETS.find((d) => String(d) === search.days) ?? 30;
  const preset = lastDubaiDays(wanted);
  // A very long custom period is cut to its latest year.
  const days = custom ? daysOf({ from: new Date(Math.max(Date.parse(picked!.from), Date.parse(picked!.to) - (MAX_DAYS - 1) * 86_400_000)).toISOString().slice(0, 10), to: picked!.to }) : preset;
  const range = { from: days[0]!, to: days.at(-1)! };
  const prev = previousRange(range);
  const prevDays = daysOf(prev);

  const [now, before, applied, appliedBefore, came, cameBefore, started, counts, recent, jobs, connections] = await Promise.all([
    loadResults(db, range),
    loadResults(db, prev),
    dailyCounts(db, hrApplicants, days),
    dailyCounts(db, hrApplicants, prevDays),
    dailyCounts(db, hrVisits, days, "visit"),
    dailyCounts(db, hrVisits, prevDays, "visit"),
    dailyCounts(db, hrVisits, days, "start"),
    statusCounts(db),
    listApplicants(db, {}, 1, 7),
    listJobs(db),
    listConnections(db),
  ]);
  const t = totalsOf(now.sources);
  const b = totalsOf(before.sources);
  const total = t.applicants;
  const direct = now.sources.find((s) => s.source === "direct")?.applicants ?? 0;
  const everyone = sum(Object.values(counts));
  const inProgress = counts.shortlisted + counts.interview + counts.offer;
  const decided = counts.hired + counts.rejected;
  const hasAccount = connections.some((c) => c.accountId);
  const delta = (k: keyof Totals) => pctChange(t[k], b[k]);
  const rate = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : "0%");
  const ad = (k: "impressions" | "clicks", hint: string): Pick<Kpi, "value" | "hint" | "change"> =>
    hasAccount ? { value: formatInt(t[k]), hint, change: delta(k) } : { value: "-", hint: "Choose an ad account in Settings" };

  const kpis: Kpi[] = [
    { label: "Saw an ad", ...ad("impressions", "Times your job ads were shown") },
    { label: "Clicked an ad", ...ad("clicks", `${rate(t.clicks, t.impressions)} of times shown`) },
    { label: "Visited the site", value: formatInt(t.visitors), change: delta("visitors"), hint: "Careers site, every source" },
    { label: "Opened a job", value: formatInt(t.visits), change: delta("visits"), hint: "Job pages opened" },
    { label: "Started applying", value: formatInt(t.started), change: delta("started"), hint: `${rate(t.started, t.visits)} of jobs opened` },
    { label: "Applied", value: formatInt(t.applicants), change: delta("applicants"), hint: `${rate(t.applicants, t.visits)} of jobs opened` },
    { label: "Shortlisted", value: formatInt(t.shortlisted), change: delta("shortlisted"), hint: `${t.hired} hired` },
    {
      label: "Cost per applicant",
      value: hasAccount && now.totalSpend && total ? money(now.totalSpend / total) : "-",
      change: before.totalSpend && b.applicants && total ? pctChange(now.totalSpend / total, before.totalSpend / b.applicants) : null,
      lowerIsBetter: true,
      hint: hasAccount ? `${money(now.totalSpend)} spent` : "Needs an ad account",
    },
  ];
  const funnel = [
    { label: "Visited", value: t.visitors },
    { label: "Opened a job", value: t.visits },
    { label: "Started", value: t.started },
    { label: "Applied", value: t.applicants },
    { label: "Shortlisted", value: t.shortlisted },
  ];
  const line = steps(applied);
  const lineBefore = steps(appliedBefore);
  const visitLine = steps(came);
  const ends = (n: number) => [{ at: 0, text: short(range.from) }, { at: n - 1, text: short(range.to), strong: true }];

  const tasks = [
    { done: hasAccount, title: "Choose your ad account", note: "Settings · for ad views, clicks and spend", href: "/settings#sources" },
    { done: jobs.some((j) => j.status === "open"), title: "Publish a job", note: "Jobs · goes on the careers site", href: "/jobs" },
    { done: everyone > 0, title: "Get your first CV", note: "Applicants", href: "/applicants" },
    { done: everyone > 0 && counts.new === 0, title: "Review every new CV", note: counts.new ? `${counts.new} waiting` : "Applicants", href: "/applicants?status=new" },
  ];

  return (
    <div className="hr-stack">
      <form method="get" action="/" className="hr-filters" style={{ margin: 0, alignItems: "center" }}>
        {PRESETS.map((d) => (
          <Link key={d} href={`/?days=${d}`} className={`hr-btn sm ${!custom && d === wanted ? "" : "white"}`} aria-current={!custom && d === wanted ? "true" : undefined}>{d} days</Link>
        ))}
        <DateRangeInputs key={`${range.from}:${range.to}`} className="hr-in hr-date" from={range.from} to={range.to} today={today} toMax={today} fromLabel="From" toLabel="To" />
        <button className="hr-btn sm white" type="submit">Apply</button>
        <span className="hr-mut">Compared with {short(prev.from)} – {short(prev.to)}</span>
      </form>

      <div className="hr-grid">
        <Card className="c5">
          <div className="hr-split">
            <div>
              <header className="hr-card-head">
                <span className="hr-ic"><HrIcon name="shield" size={14} /></span>
                <h2>Applications</h2>
              </header>
              <p className="hr-big">{total} <Chip>{change(total, sum(appliedBefore))}</Chip></p>
              <div className="hr-with-end" style={{ marginTop: 26 }}>
                <LineChart label={`Applications over the period, ${total} in total`} now={line} before={lineBefore} labels={ends(line.length)} end={<DotNumber value={total} />} />
              </div>
            </div>
            <div className="hr-inset">
              <div className="hr-inset-top">
                <header className="hr-card-head">
                  <span className="hr-ic"><HrIcon name="mega" size={14} /></span>
                  <h2>From links</h2>
                </header>
                <p className="hr-big">{pct(total - direct, total)}% <Chip>{total - direct}</Chip></p>
              </div>
              <div className="hr-inset-sub">
                <header className="hr-card-head">
                  <span className="hr-ic"><HrIcon name="user" size={14} /></span>
                  <h2>Direct</h2>
                </header>
                <p className="hr-big">{pct(direct, total)}% <Chip>{direct}</Chip></p>
              </div>
            </div>
          </div>
        </Card>

        <Card className="c4" icon="globe" title="Site visitors" right={`${short(range.from)} – ${short(range.to)}`}>
          <p className="hr-big">{formatInt(t.visitors)} <Chip>{change(t.visitors, b.visitors)}</Chip></p>
          <p className="hr-mut" style={{ margin: "6px 0 12px" }}>
            <b style={{ color: "#111" }}>{came.at(-1)}</b> on {short(range.to)}
          </p>
          <LineChart color="#3f6dc0" height={166} label={`Careers site visitors, ${t.visitors} in total`} now={visitLine} before={steps(cameBefore)} labels={ends(visitLine.length)} />
        </Card>

        <Card className="c3" icon="users" title="Hiring progress" right="All time">
          <p className="hr-big">{pct(everyone - counts.new, everyone)}% <Chip>reviewed</Chip></p>
          <p className="hr-mut" style={{ marginTop: 6 }}>{everyone - counts.new} of {everyone} applicants looked at</p>
          <div className="hr-bar"><i style={{ width: `${pct(decided, everyone)}%` }} /><i style={{ width: `${pct(inProgress, everyone)}%` }} /></div>
          <div className="hr-scale"><span>0</span><span>25%</span><span>50%</span><span>75%</span><span>100%</span></div>
          <div className="hr-trio">
            <div><span>Decided</span><b style={{ "--c": "#3f6dc0" } as React.CSSProperties}>{decided}</b></div>
            <div><span>In progress</span><b style={{ "--c": "#111" } as React.CSSProperties}>{inProgress}</b></div>
            <div><span>New</span><b>{counts.new}</b></div>
          </div>
        </Card>
      </div>

      <KpiStrip items={kpis} caption="Saw and clicked count only ads for your jobs. Visited, opened and started count each browser tab once, from every source." t={englishT} />

      <div className="tt-panels">
        <section className="tt-card">
          <div className="tt-panel-head"><h3 className="tt-h3">From visit to hire</h3><span className="tt-pill">{days.length} days</span></div>
          <FunnelChart steps={funnel} t={englishT} />
        </section>
        <TrendChart
          title="Trends"
          dates={days}
          series={[
            { key: "spend", label: "Visited", values: came },
            { key: "sessions", label: "Started applying", values: started },
            { key: "enquiries", label: "Applied", values: applied },
          ]}
          t={englishT}
        />
        <section className="tt-card">
          <div className="tt-panel-head"><h3 className="tt-h3">Applicants by source</h3></div>
          {total === 0 ? <p className="tt-empty">No applicants in this period.</p> : <ChannelBars rows={now.sources.filter((s) => s.applicants > 0).map((s) => ({ label: SOURCE_LABEL[s.source!], value: s.applicants, display: String(s.applicants) }))} t={englishT} />}
        </section>
      </div>

      <div className="hr-grid">
        <Card className="c7" icon="globe" title="Where people come from" right={<Link href={`/results?days=${custom ? 30 : wanted}`}>Full results</Link>}>
          <Steps first="Source" rows={now.sources} name={(r) => SOURCE_LABEL[r.source!]} ads={hasAccount} visited />
        </Card>
        <Card className="c5" icon="bag" title="By job">
          <Steps first="Job" rows={now.jobs.filter((r) => r.visits + r.applicants + r.clicks > 0)} name={(r) => <Link href={`/jobs/${r.key}`}>{r.label}</Link>} />
        </Card>

        <Card className="c8" icon="users" title="Latest applicants" right={<Link href="/applicants">See all</Link>}>
          {recent.rows.length === 0 ? (
            <Empty>Applicants appear here as soon as someone applies.</Empty>
          ) : (
            <div className="hr-tw">
              <table className="hr-table">
                <thead><tr><th>Name</th><th>Job</th><th>From</th><th>Applied</th><th>Status</th></tr></thead>
                <tbody>
                  {recent.rows.map((a) => (
                    <tr key={a.id}>
                      <td><Link href={`/applicants/${a.id}`} className="hr-who"><Avatar name={a.fullName} />{a.fullName}</Link></td>
                      <td>{a.jobTitle}</td>
                      <td>{SOURCE_LABEL[a.source]}</td>
                      <td className="hr-mut" title={fmtDate(a.createdAt)}>{ago(a.createdAt)}</td>
                      <td><StatusPill status={a.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        <Card className="c4" icon="check" title="To do" right={<Chip>{tasks.filter((x) => x.done).length} / {tasks.length}</Chip>}>
          <div className="hr-rows">
            {tasks.map((x) => (
              <Link key={x.title} href={x.href} className="hr-rowi">
                <span style={{ flex: 1 }}>{x.title}<small>{x.note}</small></span>
                <span className={`hr-tick${x.done ? " on" : ""}`} style={{ flex: "none" }} role="img" aria-label={x.done ? "Done" : "To do"}>{x.done && <HrIcon name="check" size={12} />}</span>
              </Link>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

/** One line per source or job: from ad click to application. */
function Steps({ first, rows, name, ads = false, visited = false }: { first: string; rows: ResultRow[]; name: (r: ResultRow) => React.ReactNode; ads?: boolean; visited?: boolean }) {
  if (rows.length === 0) return <Empty>Nobody yet in this period.</Empty>;
  return (
    <div className="hr-tw">
      <table className="hr-table">
        <thead><tr><th>{first}</th>{ads && <th className="num">Ad clicks</th>}{visited && <th className="num">Visited</th>}<th className="num">Opened job</th><th className="num">Started</th><th className="num">Applied</th><th className="num">Applied rate</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <td><b style={{ fontWeight: 500 }}>{name(r)}</b></td>
              {ads && <td className="num">{formatInt(r.clicks)}</td>}
              {visited && <td className="num">{formatInt(r.visitors)}</td>}
              <td className="num">{formatInt(r.visits)}</td>
              <td className="num">{formatInt(r.started)}</td>
              <td className="num"><b style={{ fontWeight: 600 }}>{formatInt(r.applicants)}</b></td>
              <td className="num">{r.visits ? `${pct(r.applicants, r.visits)}%` : "-"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
