import { requireUser } from "@/lib/session";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { JobsTable } from "@/components/hr/JobsTable";
import { Card, Empty, HrIcon } from "@/components/hr/ui";
import { ago, isHr, SOURCE_LABEL } from "@/lib/hr";
import { listApplicants } from "@/server/hr/applicants";
import { jobCounts, listJobs } from "@/server/hr/jobs";

export const metadata = { title: "Jobs" };

export default async function JobsPage() {
  await requireUser();
  if (!isHr()) notFound();
  const db = getDb();
  const [all, counts, recent] = await Promise.all([listJobs(db), jobCounts(db), listApplicants(db, {}, 1, 6)]);
  const jobs = all.filter((j) => j.status !== "closed");
  const closed = all.length - jobs.length;
  return (
    <div className="hr-grid">
      <Card className="c8" icon="bag" title="Jobs" right={<>{closed > 0 && <Link href="/jobs/closed" className="hr-btn soft sm">Closed jobs ({closed})</Link>}<Link href="/jobs/new" className="hr-btn sm"><HrIcon name="plus" size={14} /> Post a job</Link></>}>
        {jobs.length === 0 ? (
          <Empty>{closed ? "No current jobs." : "No jobs yet."} Post one and it appears on the careers site.</Empty>
        ) : (
          <JobsTable jobs={jobs} counts={counts} />
        )}
      </Card>
      <Card className="c4" icon="clock" title="Recent activity">
        {recent.rows.length === 0 ? (
          <Empty>Nothing yet.</Empty>
        ) : (
          <div className="hr-rows">
            {recent.rows.map((a) => (
              <Link key={a.id} href={`/applicants/${a.id}`} className="hr-rowi">
                <span className="hr-ic" style={{ background: "#fff" }}><HrIcon name="file" size={14} /></span>
                <span>{a.fullName}<small>Applied for {a.jobTitle} · {SOURCE_LABEL[a.source]}</small></span>
                <small>{ago(a.createdAt)}</small>
              </Link>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
