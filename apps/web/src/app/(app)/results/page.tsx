import { requireUser } from "@/lib/session";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, Empty } from "@/components/hr/ui";
import { getDb } from "@/db/client";
import { isHr, SOURCE_LABEL } from "@/lib/hr";
import { lastDubaiDays, loadResults, type ResultRow } from "@/server/hr/results";

export const metadata = { title: "Results" };

const aed = (n: number) => `AED ${n.toLocaleString("en-GB", { maximumFractionDigits: n < 100 ? 2 : 0 })}`;
const each = (spend: number | null, n: number) => (spend === null || n === 0 ? "-" : aed(spend / n));

function Table({ first, rows, empty }: { first: string; rows: ResultRow[]; empty: string }) {
  if (rows.length === 0) return <Empty>{empty}</Empty>;
  return (
    <div className="hr-tw">
      <table className="hr-table">
        <thead><tr><th>{first}</th><th className="num">Spend</th><th className="num">Ad views</th><th className="num">Ad clicks</th><th className="num">Opened job</th><th className="num">Started</th><th className="num">Applied</th><th className="num">Shortlisted</th><th className="num">Hired</th><th className="num">Per applicant</th><th className="num">Per hire</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <td><span className="hr-who"><span>{r.source && r.key === r.source ? SOURCE_LABEL[r.source] : r.label}{r.key !== r.source && (r.note || r.source) && <small>{[r.source && SOURCE_LABEL[r.source], r.note !== r.label && r.note].filter(Boolean).join(" · ")}</small>}</span></span></td>
              <td className="num">{r.spend === null ? "-" : aed(r.spend)}</td><td className="num">{r.impressions.toLocaleString("en-GB")}</td><td className="num">{r.clicks.toLocaleString("en-GB")}</td><td className="num">{r.visits}</td><td className="num">{r.started}</td><td className="num">{r.applicants}</td><td className="num">{r.shortlisted}</td><td className="num">{r.hired}</td>
              <td className="num">{each(r.spend, r.applicants)}</td><td className="num">{each(r.spend, r.hired)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function ResultsPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  await requireUser();
  if (!isHr()) notFound();
  const wanted = Number((await searchParams).days);
  const days = [7, 30, 90].find((d) => d === wanted) ?? 30;
  const list = lastDubaiDays(days);
  const r = await loadResults(getDb(), { from: list[0]!, to: list.at(-1)! });
  const sum = (k: "visits" | "applicants" | "shortlisted" | "hired") => r.jobs.reduce((n, x) => n + x[k], 0);
  const applicants = sum("applicants");
  const visits = sum("visits");
  return (
    <div className="hr-grid">
      <div className="c12 hr-actions">
        {[7, 30, 90].map((d) => <Link key={d} href={`/results?days=${d}`} className={`hr-btn sm ${d === days ? "" : "white"}`} aria-current={d === days ? "true" : undefined}>{d} days</Link>)}
      </div>
      <Card className="c3" icon="chart" title="Ad spend"><p className="hr-big">{aed(r.totalSpend)}</p><p className="hr-mut">On campaigns matched to a job</p></Card>
      <Card className="c3" icon="globe" title="Job page visits"><p className="hr-big">{visits}</p><p className="hr-mut">{visits ? `${Math.round((applicants / visits) * 100)} applicants per 100 visits` : "From every source"}</p></Card>
      <Card className="c3" icon="users" title="Applicants"><p className="hr-big">{applicants}</p><p className="hr-mut">{r.totalSpend && applicants ? `${aed(r.totalSpend / applicants)} each, across all sources` : `${sum("shortlisted")} shortlisted or further`}</p></Card>
      <Card className="c3" icon="check" title="Hired"><p className="hr-big">{sum("hired")}</p><p className="hr-mut">Of people who applied in this period</p></Card>
      <Card className="c12" icon="globe" title="By source"><Table first="Source" rows={r.sources} empty="Nothing yet in this period." /></Card>
      <Card className="c12" icon="bag" title="By job"><Table first="Job" rows={r.jobs} empty="No jobs yet." /></Card>
      <Card className="c12" icon="mega" title="By ad"><Table first="Ad" rows={r.ads} empty="Ads appear here once people click your tracking links." /></Card>
    </div>
  );
}
