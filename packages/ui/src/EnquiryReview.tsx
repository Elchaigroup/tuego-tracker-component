import {
  DECISION_ROLES,
  LABELS,
  QUALIFICATION_STATUSES,
  WORKFLOW_FITS,
  type Enquiry,
} from "@tuego/core";
import { formatDateTime } from "./format";
import { CampaignStatusBadge, StatusBadge } from "./StatusBadge";

export interface ReviewerOption {
  email: string;
  name?: string | null;
}

export interface EnquiryReviewProps {
  enquiry: Enquiry;
  reviewers: ReviewerOption[];
  /** Pre-selected reviewer when the enquiry has none yet, typically the signed-in user. */
  defaultReviewer?: string;
  /**
   * Called with the form's FormData on save. Works with React 19 form actions (including server actions).
   * Field names: enquiryId, reviewer, status, reason, salesConversationHeld ("on" when ticked), agreedNextStep,
   * decisionRole, workflowFit.
   */
  action?: (formData: FormData) => void | Promise<void>;
  readOnly?: boolean;
  /** Shown after a save. */
  notice?: string | null;
  /** The synced campaign this enquiry matched, with its platform status. */
  campaign?: { name: string; status: string | null; platform?: string } | null;
}

/** The detail view for one enquiry with the reviewer's qualification fields. */
export function EnquiryReview({ enquiry: e, reviewers, defaultReviewer, action, readOnly, notice, campaign }: EnquiryReviewProps) {
  const r = e.review;
  const a = e.attribution;
  return (
    <div className="tt-review">
      <section className="tt-card">
        <header className="tt-card-head">
          <div>
            <h2 className="tt-h2">{e.fullName}</h2>
            <div className="tt-sub">
              {e.role} · {e.company}
            </div>
          </div>
          <StatusBadge status={r.status} />
        </header>
        <dl className="tt-dl">
          <dt>Work email</dt>
          <dd>{e.workEmail}</dd>
          {e.phone && (
            <>
              <dt>Phone</dt>
              <dd>{e.phone}</dd>
            </>
          )}
          <dt>City</dt>
          <dd>{LABELS.city[e.city]}</dd>
          <dt>Company size</dt>
          <dd>{e.companySize}</dd>
          <dt>Workflow</dt>
          <dd>{LABELS.workflow[e.workflow]}</dd>
          {e.improve && (
            <>
              <dt>What they want to improve</dt>
              <dd className="tt-prewrap">{e.improve}</dd>
            </>
          )}
          <dt>Submitted</dt>
          <dd>{formatDateTime(e.submittedAt)}</dd>
          <dt>Campaign</dt>
          <dd>
            {campaign && (
              <div>
                <strong>{campaign.name}</strong> <CampaignStatusBadge status={campaign.status} />
              </div>
            )}
            {a.utm_campaign ?? "(none)"}
            {a.utm_content ? ` / ${a.utm_content}` : ""}
            {a.utm_source ? ` · ${a.utm_source}` : ""}
            {a.utm_medium ? `/${a.utm_medium}` : ""}
          </dd>
          <dt>Consent</dt>
          <dd>
            Analytics {e.consentAnalytics ? "granted" : "denied"} · Marketing {e.consentMarketing ? "granted" : "denied"}
          </dd>
        </dl>
        <div className="tt-tags">
          {e.repeatContact && <span className="tt-tag">Repeat contact</span>}
          {e.isSpam && <span className="tt-tag tt-tag-warn">Flagged as spam (honeypot)</span>}
          {e.sample && <span className="tt-tag">Sample data</span>}
          {e.test && <span className="tt-tag tt-tag-warn">Test record from {e.origin ?? "a preview deployment"}: not counted in reporting</span>}
        </div>
      </section>

      <section className="tt-card">
        <h3 className="tt-h3">Qualification</h3>
        <ul className="tt-checklist">
          <li>Check the city: Dubai, Abu Dhabi or Other.</li>
          <li>Check the company size.</li>
          <li>Establish the contact&apos;s role in the decision.</li>
          <li>Decide whether the workflow fits TUEGO.</li>
        </ul>
        {notice && <p className="tt-notice">{notice}</p>}
        <form action={action} className="tt-form">
          <input type="hidden" name="enquiryId" value={e.id} />
          <fieldset disabled={readOnly}>
            <label>
              Reviewer
              <select name="reviewer" defaultValue={r.reviewer ?? defaultReviewer ?? ""}>
                <option value="">Unassigned</option>
                {reviewers.map((rv) => (
                  <option key={rv.email} value={rv.email}>
                    {rv.name ? `${rv.name} (${rv.email})` : rv.email}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Role in the decision
              <select name="decisionRole" defaultValue={r.decisionRole}>
                {DECISION_ROLES.map((d) => (
                  <option key={d} value={d}>
                    {LABELS.decisionRole[d]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Workflow fit
              <select name="workflowFit" defaultValue={r.workflowFit}>
                {WORKFLOW_FITS.map((w) => (
                  <option key={w} value={w}>
                    {LABELS.workflowFit[w]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Qualification status
              <select name="status" defaultValue={r.status}>
                {QUALIFICATION_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {LABELS.status[s]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Qualification reason
              <textarea name="reason" rows={3} defaultValue={r.reason ?? ""} maxLength={2000} />
            </label>
            <label className="tt-check">
              <input type="checkbox" name="salesConversationHeld" defaultChecked={r.salesConversationHeld} />
              Sales conversation held
            </label>
            <label>
              Agreed next step
              <textarea name="agreedNextStep" rows={2} defaultValue={r.agreedNextStep ?? ""} maxLength={2000} />
            </label>
            {!readOnly && (
              <button type="submit" className="tt-button">
                Save review
              </button>
            )}
          </fieldset>
        </form>
      </section>
    </div>
  );
}
