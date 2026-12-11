import Link from "next/link";
import { fmtDate, PAY_LABEL } from "@/lib/hr";
import type { HrJob, jobCounts } from "@/server/hr/jobs";
import { Chip, HrIcon, JobPill } from "./ui";

/** A list of jobs with their visits and applicants. */
export function JobsTable({ jobs, counts }: { jobs: HrJob[]; counts: Awaited<ReturnType<typeof jobCounts>> }) {
  const max = Math.max(1, ...jobs.map((j) => counts.get(j.id)?.applicants ?? 0));
  return (
    <div className="hr-tw">
      <table className="hr-table">
        <thead><tr><th>Job</th><th className="num">Visits</th><th>Applicants</th><th>New</th><th>Posted</th><th>Status</th></tr></thead>
        <tbody>
          {jobs.map((j) => {
            const c = counts.get(j.id) ?? { visits: 0, applicants: 0, unread: 0 };
            return (
              <tr key={j.id}>
                <td><Link href={`/jobs/${j.id}`} className="hr-who"><span className="hr-ic"><HrIcon name="bag" size={14} /></span><span>{j.title}<small>{[j.payType !== "paid" && PAY_LABEL[j.payType], j.department, j.location].filter(Boolean).join(" · ") || "No location"}</small></span></Link></td>
                <td className="num">{c.visits}</td>
                <td>
                  <Link href={`/applicants?job=${j.id}`} style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
                    <span style={{ width: 70, height: 6, borderRadius: 9, background: "#f1f1f3", overflow: "hidden" }}><span style={{ display: "block", height: "100%", width: `${(c.applicants / max) * 100}%`, background: "#111", borderRadius: 9 }} /></span>
                    {c.applicants}
                  </Link>
                </td>
                <td>{c.unread ? <Chip>{c.unread}</Chip> : <span className="hr-mut">0</span>}</td>
                <td className="hr-mut">{j.publishedAt ? fmtDate(j.publishedAt) : "Not yet"}</td>
                <td><JobPill status={j.status} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
