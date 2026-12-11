import { saveJobAction } from "@/app/(app)/jobs/actions";
import { EMPLOYMENT_TYPES, JOB_STATUSES, WORKPLACES, type PayType } from "@/lib/hr";
import type { HrJob } from "@/server/hr/jobs";
import { Card } from "./ui";
import { SaveButton } from "./SaveButton";

const STATUS_HELP = { draft: "Draft: only your team sees it", open: "Live: on the careers site", paused: "Paused: hidden for now", closed: "Closed: no longer hiring" };

const PAY_HELP: [PayType, string][] = [["paid", "Paid"], ["allowance", "Allowance only"], ["unpaid", "Unpaid"]];

export function JobForm({ job, campaigns }: { job?: HrJob; campaigns: { key: string; label: string }[] }) {
  return (
    <Card icon="bag" title={job ? job.title : "Job details"}>
      <form action={saveJobAction} className="hr-form hr-jobform">
        {job && <input type="hidden" name="id" value={job.id} />}
        <label className="hr-f full">Job title<input className="hr-in" name="title" required minLength={2} maxLength={120} defaultValue={job?.title} placeholder="Sales Executive" /></label>
        <label className="hr-f">Department<input className="hr-in" name="department" maxLength={120} defaultValue={job?.department} placeholder="Sales" /></label>
        <label className="hr-f">Location<input className="hr-in" name="location" maxLength={120} defaultValue={job?.location} placeholder="Dubai, UAE" /></label>
        <label className="hr-f">Type<select className="hr-in" name="employmentType" defaultValue={job?.employmentType ?? "Full-time"}>{EMPLOYMENT_TYPES.map((x) => <option key={x}>{x}</option>)}</select></label>
        <label className="hr-f">Workplace<select className="hr-in" name="workplace" defaultValue={job?.workplace ?? "On-site"}>{WORKPLACES.map((x) => <option key={x}>{x}</option>)}</select></label>
        <label className="hr-f full">Pay <small>For Unpaid or Allowance only, applicants see a clear notice, must accept it to apply, and aren&apos;t asked what salary they expect.</small><select className="hr-in" name="payType" defaultValue={job?.payType ?? "paid"}>{PAY_HELP.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <label className="hr-f full hr-salary">Amount <small>Optional. Shown to applicants.</small><input className="hr-in" name="salary" maxLength={120} defaultValue={job?.salary} placeholder="AED 8,000 to 12,000 a month" /></label>
        <label className="hr-f full">One-line summary<input className="hr-in" name="summary" maxLength={300} defaultValue={job?.summary} /></label>
        <label className="hr-f full">About the job<textarea className="hr-in" name="description" maxLength={10000} rows={7} defaultValue={job?.description} /></label>
        <label className="hr-f full">What you need<textarea className="hr-in" name="requirements" maxLength={10000} rows={6} defaultValue={job?.requirements} placeholder={"One per line"} /></label>
        <label className="hr-f full">Extra questions <small>One per line, up to 10. Applicants must answer them.</small><textarea className="hr-in" name="questions" rows={3} defaultValue={job?.questions.join("\n")} placeholder="Do you have a UAE driving licence?" /></label>
        <div className="hr-f full">
          Ad campaigns for this job <small>Their spend counts towards this job. Campaigns whose ads use your tracking links match by themselves.</small>
          {campaigns.length === 0 ? (
            <p className="hr-mut">No campaigns yet. They appear once you choose an ad account in Settings.</p>
          ) : (
            <div className="hr-checks">
              {campaigns.map((c) => (
                <label key={c.key}><input type="checkbox" name="campaigns" value={c.key} defaultChecked={job?.campaigns.includes(c.key)} /> {c.label}</label>
              ))}
            </div>
          )}
        </div>
        <label className="hr-f">Status<select className="hr-in" name="status" defaultValue={job?.status ?? "open"}>{JOB_STATUSES.map((s) => <option key={s} value={s}>{STATUS_HELP[s]}</option>)}</select></label>
        <div className="hr-actions" style={{ alignSelf: "end", justifyContent: "flex-end" }}><SaveButton>{job ? "Save job" : "Post job"}</SaveButton></div>
      </form>
    </Card>
  );
}
