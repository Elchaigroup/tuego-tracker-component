import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ApplyForm } from "@/components/hr/ApplyForm";
import { HeroArt, HrIcon } from "@/components/hr/ui";
import { getDb } from "@/db/client";
import { isHr, PAY_LABEL, payNotice } from "@/lib/hr";
import { getJobBySlug } from "@/server/hr/jobs";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const job = isHr() ? await getJobBySlug(getDb(), (await params).slug) : null;
  return job?.status === "open" ? { title: { absolute: `${job.title} at Elchai Group` }, description: job.summary || `Apply for ${job.title} at Elchai Group.` } : {};
}

export default async function RolePage({ params }: Props) {
  if (!isHr()) notFound();
  const job = await getJobBySlug(getDb(), (await params).slug);
  if (!job || job.status === "draft") notFound();
  const open = job.status === "open";
  const notice = payNotice(job.payType, job.salary);
  return (
    <>
      <header className="hr-hero cr-hero small">
        <HeroArt />
        <div className="hr-wrap hr-hero-in">
          <div className="hr-top">
            <a href="/roles" className="hr-logo" aria-label="Elchai careers"><img src="/brands/elchai.svg" alt="" /><span>Careers</span></a>
            <a href="/roles" className="hr-pill">All jobs</a>
          </div>
          <div className="hr-hero-mid">
            <div>
              <p className="hr-kicker">{job.department || "Elchai Group"}</p>
              <h1>{job.title}</h1>
              <div className="hr-pills">{notice && <span className="hr-pill cr-pay">{PAY_LABEL[job.payType]}</span>}{[job.location, job.employmentType, job.workplace, job.salary].filter(Boolean).map((m) => <span key={m} className="hr-pill">{m}</span>)}</div>
            </div>
          </div>
        </div>
      </header>
      <main className="hr-wrap cr-body">
        <div className="cr-cols">
          <section className="hr-card">
            {notice && <div className="cr-notice" style={{ marginBottom: 20 }}><b>{notice.title}</b>{notice.text}</div>}
            {job.summary && <p style={{ fontSize: 18, letterSpacing: "-.02em", marginBottom: 6 }}>{job.summary}</p>}
            {job.description && <><h3>About the job</h3><p className="hr-prose">{job.description}</p></>}
            {job.requirements && <><h3>What you need</h3><p className="hr-prose">{job.requirements}</p></>}
            {!job.summary && !job.description && !job.requirements && <p className="hr-mut">Apply with your CV and we&apos;ll share more about this job.</p>}
            {open && <p style={{ marginTop: 26 }}><a href="#apply" className="hr-btn">Apply now <HrIcon name="arrow" size={14} /></a></p>}
          </section>
          <div id="apply">
            {open ? <ApplyForm slug={job.slug} title={job.title} questions={job.questions} notice={notice} /> : <div className="hr-card cr-done"><h2>This job is closed</h2><p className="hr-mut" style={{ marginBottom: 18 }}>We&apos;re not taking applications for it any more.</p><a className="hr-btn" href="/roles">See open jobs</a></div>}
          </div>
        </div>
        <p className="cr-foot">© {new Date().getFullYear()} Elchai Group</p>
      </main>
    </>
  );
}
