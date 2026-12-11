"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { EXPERIENCE, HEARD, KEEP_MONTHS, MAX_CV_BYTES, NOTICE, VISA } from "@/lib/hr";
import { HrIcon } from "./ui";
import { count, visitTags, type Tags } from "./visit";


const Choice = ({ name, label, options }: { name: string; label: string; options: string[] }) => (
  <label className="hr-f">{label}
    <select className="hr-in" name={name} required defaultValue=""><option value="" disabled>Choose</option>{options.map((o) => <option key={o}>{o}</option>)}</select>
  </label>
);

export function ApplyForm({ slug, title, questions, notice }: { slug: string; title: string; questions: string[]; notice: { title: string; text: string; accept: string } | null }) {
  const tags = useRef<Tags | null>(null);
  const submission = useRef("");
  const counted = useRef(false);
  const doneRef = useRef<HTMLDivElement>(null);
  const [file, setFile] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState("");

  useEffect(() => {
    if (counted.current) return;
    counted.current = true;
    tags.current = visitTags();
    count("visit", tags.current, slug);
    count("job", tags.current, slug);
  }, [slug]);

  useEffect(() => {
    if (state === "done") doneRef.current?.focus();
  }, [state]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const cv = fd.get("cv");
    if (!(cv instanceof File) || cv.size === 0) return setError("Please attach your CV.");
    if (cv.size > MAX_CV_BYTES) return setError("Your CV is too large. The limit is 8 MB.");
    setError("");
    setState("sending");
    submission.current ||= crypto.randomUUID();
    fd.set("submissionId", submission.current);
    fd.set("job", slug);
    for (const [k, v] of Object.entries(tags.current ?? visitTags())) fd.set(k, v);
    try {
      const res = await fetch("/api/careers/apply", { method: "POST", body: fd });
      if (res.ok) return setState("done");
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      setError(body.error ?? "Something went wrong. Please try again.");
    } catch {
      setError("We couldn't reach the server. Check your connection and try again.");
    }
    setState("idle");
  }

  if (state === "done")
    return (
      <div className="hr-card cr-done" ref={doneRef} tabIndex={-1} role="status">
        <div className="hr-tick on"><HrIcon name="check" size={26} /></div>
        <h2>Application sent</h2>
        <p className="hr-mut" style={{ marginBottom: 18 }}>Thank you for applying for {title}. We have your CV and will contact you if it&apos;s a match.</p>
        <a className="hr-btn soft" href="/roles">See other jobs</a>
      </div>
    );

  return (
    <section className="hr-card cr-form">
      <header className="hr-card-head"><span className="hr-ic"><HrIcon name="file" size={14} /></span><h2>Apply for this job</h2></header>
      <form onSubmit={submit} onInput={() => count("start", tags.current ?? visitTags(), slug)} className="hr-form">
        {notice && <div className="cr-notice full"><b>{notice.title}</b>{notice.text}</div>}
        <label className="hr-f full">Full name<input className="hr-in" name="fullName" required minLength={2} maxLength={120} autoComplete="name" /></label>
        <label className="hr-f">Phone<input className="hr-in" name="phone" type="tel" required minLength={6} maxLength={40} pattern="[+0-9][0-9 ().\-]+" title="Numbers only, for example +971 50 123 4567" autoComplete="tel" placeholder="+971" /></label>
        <label className="hr-f">Email<input className="hr-in" name="email" type="email" required maxLength={200} autoComplete="email" /></label>
        <label className="hr-f">City<input className="hr-in" name="city" required maxLength={120} autoComplete="address-level2" /></label>
        <Choice name="experience" label="Experience" options={EXPERIENCE} />
        <Choice name="visaStatus" label="Visa status" options={VISA} />
        <Choice name="noticePeriod" label="When can you start?" options={NOTICE} />
        {!notice && <label className="hr-f">Expected salary <input className="hr-in" name="expectedSalary" maxLength={120} placeholder="AED a month (optional)" /></label>}
        <Choice name="heardFrom" label="Where did you hear about us?" options={HEARD} />
        {questions.map((q, i) => <label key={i} className="hr-f full">{q}<textarea className="hr-in" name={`q${i}`} required maxLength={2000} style={{ minHeight: 70 }} /></label>)}
        <label className={`cr-drop full${file ? " has" : ""}`}>
          <span className="hr-ic"><HrIcon name="file" /></span>
          <span>{file ?? "Attach your CV"}<small>{file ? "Tap to change" : "PDF or Word, up to 8 MB"}</small></span>
          <input type="file" name="cv" accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(e) => setFile(e.target.files?.[0]?.name ?? null)} />
        </label>
        <div className="cr-hp" aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
        {notice && <label className="cr-notice cr-accept full"><input type="checkbox" name="payAccepted" value={notice.accept} required /><span><b>{notice.title}</b>{notice.accept}</span></label>}
        <label className="cr-consent full"><input type="checkbox" name="consent" value="yes" required /><span>I agree that Elchai Group may use my details and CV to consider me for jobs. They are deleted after {KEEP_MONTHS} months, unless I&apos;m hired.</span></label>
        {error && <p className="hr-note bad full" role="alert" style={{ margin: 0 }}>{error}</p>}
        <button className="hr-btn green full" type="submit" disabled={state === "sending"}>{state === "sending" ? "Sending…" : "Send application"}</button>
      </form>
    </section>
  );
}
