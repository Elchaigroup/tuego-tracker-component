import { requireUser } from "@/lib/session";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JobsTable } from "@/components/hr/JobsTable";
import { Card, Empty } from "@/components/hr/ui";
import { getDb } from "@/db/client";
import { isHr } from "@/lib/hr";
import { jobCounts, listJobs } from "@/server/hr/jobs";

export const metadata = { title: "Closed jobs" };

export default async function ClosedJobsPage() {
  await requireUser();
  if (!isHr()) notFound();
  const db = getDb();
  const [all, counts] = await Promise.all([listJobs(db), jobCounts(db)]);
  const jobs = all.filter((j) => j.status === "closed");
  return (
    <Card icon="bag" title="Closed jobs" right={<Link href="/jobs" className="hr-btn soft sm">Back to jobs</Link>}>
      <p className="hr-mut" style={{ marginBottom: 12 }}>To hire for one of these again, open it and set its status to Live.</p>
      {jobs.length === 0 ? <Empty>No closed jobs.</Empty> : <JobsTable jobs={jobs} counts={counts} />}
    </Card>
  );
}
