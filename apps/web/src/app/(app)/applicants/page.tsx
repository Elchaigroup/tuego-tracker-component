import { requireUser } from "@/lib/session";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Avatar, Card, Chip, Empty, StatusPill } from "@/components/hr/ui";
import { getDb } from "@/db/client";
import { APPLICANT_STATUSES, APPLICANT_STATUS_LABEL, fmtDate, isHr, SOURCES, SOURCE_LABEL } from "@/lib/hr";
import { listApplicants, PAGE_SIZE } from "@/server/hr/applicants";
import { listJobs } from "@/server/hr/jobs";

export const metadata = { title: "Applicants" };

type Search = { q?: string; job?: string; status?: string; source?: string; page?: string; notice?: string };

export default async function ApplicantsPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireUser();
  if (!isHr()) notFound();
  const { notice, page: p, ...f } = await searchParams;
  const page = Math.max(1, Math.floor(Number(p)) || 1);
  const db = getDb();
  const [{ rows, total }, jobs] = await Promise.all([listApplicants(db, f, page), listJobs(db)]);
  const href = (n: number) => `/applicants?${new URLSearchParams({ ...(Object.fromEntries(Object.entries(f).filter(([, v]) => v)) as Record<string, string>), page: String(n) })}`;
  return (
    <Card icon="users" title="Applicants" right={<Chip>{total}</Chip>}>
      {notice === "deleted" && <p className="hr-note" role="status">The applicant and their CV were deleted.</p>}
      <form className="hr-filters" method="get">
        <input className="hr-in" type="search" name="q" defaultValue={f.q} placeholder="Name, email, phone or city" aria-label="Search applicants" />
        <select className="hr-in" name="job" defaultValue={f.job ?? ""} aria-label="Job"><option value="">All jobs</option>{jobs.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}</select>
        <select className="hr-in" name="status" defaultValue={f.status ?? ""} aria-label="Status"><option value="">Any status</option>{APPLICANT_STATUSES.map((s) => <option key={s} value={s}>{APPLICANT_STATUS_LABEL[s]}</option>)}</select>
        <select className="hr-in" name="source" defaultValue={f.source ?? ""} aria-label="Source"><option value="">From anywhere</option>{SOURCES.map((s) => <option key={s} value={s}>{SOURCE_LABEL[s]}</option>)}</select>
        <button className="hr-btn sm" type="submit">Filter</button>
      </form>
      {rows.length === 0 ? (
        <Empty>{f.q || f.job || f.status || f.source ? "Nobody matches these filters." : "No applicants yet. They appear here when someone applies on the careers site."}</Empty>
      ) : (
        <div className="hr-tw">
          <table className="hr-table">
            <thead><tr><th>Name</th><th>Job</th><th>Experience</th><th>City</th><th>From</th><th>Applied</th><th>Status</th><th>CV</th></tr></thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id}>
                  <td><Link href={`/applicants/${a.id}`} className="hr-who"><Avatar name={a.fullName} size={32} /><span>{a.fullName}<small>{a.phone}</small></span></Link></td>
                  <td>{a.jobTitle}</td>
                  <td className="hr-mut">{a.experience || "Not given"}</td>
                  <td className="hr-mut">{a.city || "Not given"}</td>
                  <td>{SOURCE_LABEL[a.source]}</td>
                  <td className="hr-mut">{fmtDate(a.createdAt)}</td>
                  <td><StatusPill status={a.status} /></td>
                  <td><a className="hr-btn soft sm" href={`/api/hr/cv/${a.id}`} target="_blank" rel="noreferrer" aria-label={`Open the CV of ${a.fullName}`}>Open</a></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {total > PAGE_SIZE && (
        <div className="hr-actions" style={{ justifyContent: "center", marginTop: 16 }}>
          {page > 1 && <Link className="hr-btn soft sm" href={href(page - 1)}>Newer</Link>}
          <span className="hr-mut">Page {page} of {Math.ceil(total / PAGE_SIZE)}</span>
          {page * PAGE_SIZE < total && <Link className="hr-btn soft sm" href={href(page + 1)}>Older</Link>}
        </div>
      )}
    </Card>
  );
}
