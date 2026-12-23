import { requireUser } from "@/lib/session";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CopyButton } from "@/components/hr/CopyButton";
import { JobForm } from "@/components/hr/JobForm";
import { Card, HrIcon, JobPill } from "@/components/hr/ui";
import { getDb } from "@/db/client";
import { careersUrl, isHr, LINKEDIN_PARAMS, trackingLinks } from "@/lib/hr";
import { campaignOptions } from "@/server/hr/campaign-options";
import { getJob, jobCounts } from "@/server/hr/jobs";

export const metadata = { title: "Edit job" };

export default async function JobPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ notice?: string }> }) {
  await requireUser();
  if (!isHr()) notFound();
  const [{ id }, { notice }] = await Promise.all([params, searchParams]);
  const db = getDb();
  const job = await getJob(db, id);
  if (!job) notFound();
  const [campaigns, counts] = await Promise.all([campaignOptions(db), jobCounts(db)]);
  const c = counts.get(job.id) ?? { visits: 0, applicants: 0, unread: 0 };
  return (
    <div className="hr-grid">
      <div className="c6">
        {notice === "live" && <p className="hr-note" role="status">This job is live on the careers site. Copy a link below and put it in your ad.</p>}
        {notice === "saved" && <p className="hr-note" role="status">Saved. It isn&apos;t on the careers site until its status is Live.</p>}
        {notice === "closed" && <p className="hr-note" role="status">This job is closed. It&apos;s off the careers site, and you&apos;ll find it under <Link href="/jobs/closed"><u>Closed jobs</u></Link>.</p>}
        {notice === "invalid" && <p className="hr-note bad" role="alert">Not saved. Check the title and the length of each answer.</p>}
        <JobForm key={job.updatedAt} job={job} campaigns={campaigns} />
      </div>
      <div className="c6 hr-stack">
        <Card icon="chart" title="So far" right={<JobPill status={job.status} />}>
          <div className="hr-trio" style={{ marginTop: 0 }}>
            <div><span>Visits</span><p className="hr-big">{c.visits}</p></div>
            <div><span>Applicants</span><p className="hr-big">{c.applicants}</p></div>
            <div><span>To review</span><p className="hr-big">{c.unread}</p></div>
          </div>
          <div className="hr-actions" style={{ marginTop: 16 }}>
            <Link className="hr-btn sm" href={`/applicants?job=${job.id}`}>See applicants</Link>
            {job.status === "open" && <a className="hr-btn soft sm" href={`${careersUrl()}/roles/${job.slug}`} target="_blank" rel="noreferrer"><HrIcon name="globe" size={14} /> View job page</a>}
          </div>
        </Card>
        <Card icon="link" title="Links to share">
          <p className="hr-mut" style={{ marginBottom: 12 }}>Use the matching link in each place, and each applicant shows the campaign and ad they came from. Paste it as the ad&apos;s website link and leave the codes in: the ad platform fills them in for every click.</p>
          <div className="hr-links">
            {trackingLinks(job.slug).map((l) => (
              <div key={l.label} className="hr-linkrow"><div><b>{l.label}</b><small>{l.hint}</small></div><code title={l.url}>{l.url}</code><CopyButton text={l.url} label={l.label} /></div>
            ))}
          </div>
          <div className="cr-notice" style={{ marginTop: 12, fontSize: 13.5 }}>
            <b style={{ fontSize: 15 }}>LinkedIn ads: one setting, once</b>
            LinkedIn doesn&apos;t fill in codes inside a link. In Campaign Manager, open your account&apos;s URL tracking parameters and paste this. It then works for every LinkedIn ad.
            <div className="hr-linkrow" style={{ marginTop: 10, gridTemplateColumns: "minmax(0, 1fr) auto" }}><code>{LINKEDIN_PARAMS}</code><CopyButton text={LINKEDIN_PARAMS} label="LinkedIn setting" /></div>
          </div>
        </Card>
      </div>
    </div>
  );
}
