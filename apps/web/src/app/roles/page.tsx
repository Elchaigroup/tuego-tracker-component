import { notFound } from "next/navigation";
import { VisitCounter } from "@/components/hr/VisitCounter";
import { HeroArt, HrIcon } from "@/components/hr/ui";
import { getDb } from "@/db/client";
import { isHr, PAY_LABEL } from "@/lib/hr";
import { listOpenJobs } from "@/server/hr/jobs";

export default async function CareersPage() {
  if (!isHr()) notFound();
  const jobs = await listOpenJobs(getDb());
  return (
    <>
      <VisitCounter />
      <header className="hr-hero cr-hero">
        <HeroArt />
        <div className="hr-wrap hr-hero-in">
          <div className="hr-top"><a href="/roles" className="hr-logo" aria-label="Elchai careers"><img src="/brands/elchai.svg" alt="" /><span>Careers</span></a></div>
          <div className="hr-hero-mid">
            <div>
              <h1>Work with Elchai Group</h1>
              <p className="lead">Find a job that fits you and send us your CV. It takes a few minutes.</p>
            </div>
            <dl className="hr-stats"><div><dd>{jobs.length}<span>now</span></dd><dt>{jobs.length === 1 ? "Open job" : "Open jobs"}</dt></div></dl>
          </div>
        </div>
      </header>
      <main className="hr-wrap cr-body">
        <div className="cr-jobs">
          {jobs.length === 0 && <div className="hr-card cr-done"><h2>No open jobs right now</h2><p className="hr-mut">Please check back soon.</p></div>}
          {jobs.map((j) => (
            <a key={j.id} href={`/roles/${j.slug}`} className="cr-job">
              <div>
                <h2>{j.title}</h2>
                {j.summary && <p className="hr-mut">{j.summary}</p>}
                <div className="cr-meta">{j.payType !== "paid" && <span className="hr-chip cr-pay">{PAY_LABEL[j.payType]}</span>}{[j.location, j.employmentType, j.workplace, j.department, j.salary].filter(Boolean).map((m) => <span key={m} className="hr-chip">{m}</span>)}</div>
              </div>
              <span className="hr-btn">View job <HrIcon name="arrow" size={14} /></span>
            </a>
          ))}
        </div>
        <p className="cr-foot">© {new Date().getFullYear()} Elchai Group</p>
      </main>
    </>
  );
}
