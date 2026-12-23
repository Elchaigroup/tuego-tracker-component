import { requireUser } from "@/lib/session";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SaveButton } from "@/components/hr/SaveButton";
import { Avatar, Card, Empty, HrIcon, StatusPill } from "@/components/hr/ui";
import { getDb } from "@/db/client";
import { APPLICANT_STATUSES, APPLICANT_STATUS_LABEL, fmtDateTime, isHr, PAY_LABEL, SOURCE_LABEL, type ApplicantStatus } from "@/lib/hr";
import { getApplicant } from "@/server/hr/applicants";
import { addNoteAction, deleteApplicantAction, setStatusAction } from "../actions";

export const metadata = { title: "Applicant" };

const label = (s: string | null) => APPLICANT_STATUS_LABEL[s as ApplicantStatus] ?? s;

export default async function ApplicantPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  if (!isHr()) notFound();
  const r = await getApplicant(getDb(), (await params).id);
  if (!r) notFound();
  const { a, job, cv, events, others } = r;
  const facts: [string, string][] = [
    ["Email", a.email], ["Phone", a.phone], ["City", a.city], ["Experience", a.experience], ["Visa", a.visaStatus], ["Can start", a.noticePeriod], ["Expected salary", a.expectedSalary],
    ["Accepted pay terms", a.payAcceptedAt ? `${PAY_LABEL[a.payType]}, ${fmtDateTime(a.payAcceptedAt)}` : ""],
    ["Came from", SOURCE_LABEL[a.source]], ["Campaign", a.utmCampaign], ["Ad", a.utmContent], ["Heard about us", a.heardFrom], ["Applied", fmtDateTime(a.createdAt)],
  ];
  return (
    <div className="hr-grid">
      <div className="c8 hr-stack">
        <Card>
          <div className="hr-actions" style={{ marginBottom: 20, gap: 14 }}>
            <Avatar name={a.fullName} size={54} />
            <div style={{ flex: 1, minWidth: 160 }}>
              <h2 style={{ fontSize: 24, fontWeight: 400, letterSpacing: "-.04em" }}>{a.fullName}</h2>
              <Link className="hr-mut" href={`/jobs/${job.id}`}>{job.title}</Link>
            </div>
            {a.payType !== "paid" && <span className="hr-tag cr-pay">{PAY_LABEL[a.payType]}: accepted</span>}
            <StatusPill status={a.status} />
          </div>
          <dl className="hr-facts">
            {facts.filter(([, v]) => v).map(([k, v]) => (
              <div key={k}><dt>{k}</dt><dd>{k === "Email" ? <a href={`mailto:${v}`}>{v}</a> : k === "Phone" ? <a href={`tel:${v.replace(/[^\d+]/g, "")}`}>{v}</a> : v}</dd></div>
            ))}
          </dl>
        </Card>
        {a.answers.length > 0 && (
          <Card icon="list" title="Answers">
            <div className="hr-rows">{a.answers.map((x, i) => <div key={i} className="hr-rowi" style={{ display: "block" }}><small>{x.q}</small><span className="hr-prose">{x.a || "Not answered"}</span></div>)}</div>
          </Card>
        )}
        <Card icon="note" title="Notes and history">
          <form action={addNoteAction} style={{ display: "grid", gap: 8, marginBottom: 14, justifyItems: "end" }}>
            <input type="hidden" name="id" value={a.id} />
            <textarea className="hr-in" name="note" required maxLength={4000} style={{ minHeight: 76 }} placeholder="Add a note for your team" aria-label="Note" />
            <SaveButton className="hr-btn sm">Add note</SaveButton>
          </form>
          {events.length === 0 ? <Empty>No notes yet.</Empty> : (
            <div className="hr-rows">
              {events.map((e) => (
                <div key={e.id} className="hr-rowi" style={{ alignItems: "flex-start" }}>
                  <span className="hr-ic" style={{ background: "#fff" }}><HrIcon name={e.kind === "note" ? "note" : "arrow"} size={14} /></span>
                  <span className="hr-prose">{e.kind === "note" ? e.note : `${label(e.fromValue)} → ${label(e.toValue)}`}</span>
                  <small>{fmtDateTime(e.createdAt)}</small>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
      <div className="c4 hr-stack">
        <div className="hr-inset">
          <div className="hr-inset-top">
            <header className="hr-card-head"><span className="hr-ic"><HrIcon name="file" size={14} /></span><h2>CV</h2></header>
            <a className="hr-btn white" href={`/api/hr/cv/${a.id}`} target="_blank" rel="noreferrer">Open CV</a>
          </div>
          <div className="hr-inset-sub" style={{ gap: 4 }}>
            <b style={{ fontWeight: 500, overflowWrap: "anywhere" }}>{cv?.fileName ?? "No file"}</b>
            {cv && <span className="hr-mut">{cv.size < 1024 * 1024 ? `${Math.ceil(cv.size / 1024)} KB` : `${(cv.size / 1024 / 1024).toFixed(1)} MB`} · <a href={`/api/hr/cv/${a.id}?download=1`}>Download</a></span>}
          </div>
        </div>
        <Card icon="check" title="Move to">
          <form action={setStatusAction} className="hr-actions">
            <input type="hidden" name="id" value={a.id} />
            {APPLICANT_STATUSES.map((s) => (
              <button key={s} type="submit" name="status" value={s} disabled={s === a.status} className={`hr-btn sm ${s === "hired" ? "green" : s === "rejected" ? "red" : "soft"}`}>{APPLICANT_STATUS_LABEL[s]}</button>
            ))}
          </form>
        </Card>
        {others.length > 0 && (
          <Card icon="bag" title="Also applied for">
            <div className="hr-rows">{others.map((o) => <Link key={o.id} className="hr-rowi" href={`/applicants/${o.id}`}><span>{o.title}<small>{fmtDateTime(o.createdAt)}</small></span></Link>)}</div>
          </Card>
        )}
        <form action={deleteApplicantAction}>
          <input type="hidden" name="id" value={a.id} />
          <SaveButton className="hr-btn soft sm" confirm={`Delete ${a.fullName} and their CV? This cannot be undone.`}>Delete applicant</SaveButton>
        </form>
      </div>
    </div>
  );
}
