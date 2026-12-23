import {
  DECISION_ROLES,
  FOLLOW_UP_STATES,
  LABELS,
  QUALIFICATION_STATUSES,
  WORKFLOW_FITS,
  formatRequest,
  isGpuRequest,
  type Enquiry,
  type EnquiryForm,
  type WorkflowFit,
} from "@tuego/core";
import { formatDubaiDateTime } from "./format";
import { englishT, type Translate } from "./i18n";
import { CampaignStatusBadge, StatusBadge } from "./StatusBadge";

export interface ReviewerOption {
  email: string;
  name?: string | null;
}

/** What the reviewer checks before qualifying an enquiry, and how the fit field reads. */
export interface QualificationCriteria {
  checklist: readonly string[];
  fitLabel: string;
  fitOptions: Readonly<Record<WorkflowFit, string>>;
  /** Enquiries of these forms answer each point Yes or No, and the app refuses a decision either way until all are. */
  answeredForms?: readonly EnquiryForm[];
}

/** TUEGO's criteria, the default for every brand. */
export const TUEGO_QUALIFICATION: QualificationCriteria = {
  checklist: ["Check the city: Dubai, Abu Dhabi or Other.", "Check the company size.", "Establish the contact's role in the decision.", "Decide whether the workflow fits TUEGO."],
  fitLabel: "Workflow fit",
  fitOptions: LABELS.workflowFit,
};

/** NFC's criteria for a qualified dealer (executive approver, 14 Dec 2026), shown instead of TUEGO's on NFC enquiries. */
export const NFC_QUALIFICATION: QualificationCriteria = {
  checklist: [
    "A UAE premium or collector-car dealership.",
    "A relevant commercial contact at the dealership.",
    "A car that has been sitting in stock or a local offer nearing expiry increases priority. Neither is a requirement.",
  ],
  fitLabel: "NFC's criteria",
  fitOptions: { fits: "Meets NFC's criteria", partial: "Partly meets them", no_fit: "Does not meet them", unknown: "Not yet assessed" },
  // On a dealer application, both a qualified and a not-qualified decision need every point answered (executive
  // approver, 22 Dec 2026). The points are about the dealer, so a buyer request keeps them as a plain list.
  answeredForms: ["pilot_application"],
};

export interface EnquiryReviewProps {
  enquiry: Enquiry;
  reviewers: ReviewerOption[];
  /**
   * Called with the form's FormData on save. Works with React 19 form actions (including server actions).
   * Field names: enquiryId, reviewer, status, reason, salesConversationHeld ("on" when ticked), agreedNextStep,
   * decisionRole, workflowFit; with answered criteria also checklistCount and checklist_0, checklist_1… ("yes" or "no").
   */
  action?: (formData: FormData) => void | Promise<void>;
  /** Optional action that changes whether this record is included in reporting. */
  testStatusAction?: (formData: FormData) => void | Promise<void>;
  /** Optional action that saves the follow-up. Field names: enquiryId, followUpState, followUpNote. */
  followUpAction?: (formData: FormData) => void | Promise<void>;
  readOnly?: boolean;
  /** Shown after a save. */
  notice?: string | null;
  /** The synced campaign this enquiry matched, with its platform status. */
  campaign?: { name: string; status: string | null; platform?: string } | null;
  /** The brand's qualification criteria; TUEGO's by default. */
  criteria?: QualificationCriteria;
  t?: Translate;
}

/** The detail view for one enquiry with the reviewer's qualification fields. */
export function EnquiryReview({ enquiry: e, reviewers, action, testStatusAction, followUpAction, readOnly, notice, campaign, criteria = TUEGO_QUALIFICATION, t = englishT }: EnquiryReviewProps) {
  const r = e.review;
  const answered = criteria.answeredForms?.includes(e.form) ?? false;
  const a = e.attribution;
  const f = e.followUp;
  return (
    <div className="tt-review">
      <section className="tt-card">
        <header className="tt-card-head">
          <div>
            <h2 className="tt-h2">{e.fullName}</h2>
            <div className="tt-sub">{[e.role, e.company].filter(Boolean).join(" · ")}</div>
          </div>
          <StatusBadge status={r.status} t={t} />
        </header>
        <dl className="tt-dl">
          <dt>{t("Work email")}</dt>
          <dd>{e.workEmail}</dd>
          {e.phone && (
            <>
              <dt>{t("Phone")}</dt>
              <dd>{e.phone}</dd>
            </>
          )}
          {e.details ? (
            <>
              <dt>{t(isGpuRequest(e.details) ? "GPU request" : LABELS.form[e.details.kind])}</dt>
              <dd>{formatRequest(e.details, t("from|start month"))}</dd>
              {isGpuRequest(e.details) && (
                <>
                  <dt>{t("Organisation type")}</dt>
                  <dd>{t(LABELS.orgType[e.details.org_type])}</dd>
                  {e.details.notes && (
                    <>
                      <dt>{t("Notes")}</dt>
                      <dd className="tt-prewrap">{e.details.notes}</dd>
                    </>
                  )}
                </>
              )}
            </>
          ) : (
            <>
              <dt>{t("City")}</dt>
              <dd>{e.city ? t(LABELS.city[e.city]) : "—"}</dd>
              <dt>{t("Company size")}</dt>
              <dd>{e.companySize ?? "—"}</dd>
              <dt>{t("Workflow")}</dt>
              <dd>{e.workflow ? t(LABELS.workflow[e.workflow]) : "—"}</dd>
            </>
          )}
          {e.improve && (
            <>
              <dt>{t("What they want to improve")}</dt>
              <dd className="tt-prewrap">{e.improve}</dd>
            </>
          )}
          <dt>{t("Submitted")}</dt>
          <dd>{formatDubaiDateTime(e.submittedAt)}</dd>
          <dt>{t("Campaign")}</dt>
          <dd>
            {campaign && (
              <div>
                <strong>{campaign.name}</strong> <CampaignStatusBadge status={campaign.status} t={t} />
              </div>
            )}
            {a.utm_campaign ?? t("(none)")}
            {a.utm_content ? ` / ${a.utm_content}` : ""}
            {a.utm_source ? ` · ${a.utm_source}` : ""}
            {a.utm_medium ? `/${a.utm_medium}` : ""}
          </dd>
          <dt>{t("Consent")}</dt>
          <dd>
            {t(e.consentAnalytics ? "Analytics granted" : "Analytics denied")} · {t(e.consentMarketing ? "Marketing granted" : "Marketing denied")}
          </dd>
        </dl>
        <div className="tt-tags">
          {e.repeatContact && <span className="tt-tag">{t("Repeat contact")}</span>}
          {e.isSpam && <span className="tt-tag tt-tag-warn">{t("Flagged as spam (honeypot)")}</span>}
          {e.sample && <span className="tt-tag">{t("Sample data")}</span>}
          {e.test && (
            <span className="tt-tag tt-tag-warn">
              {e.origin
                ? t("Test record from {origin}: not counted in reporting", { origin: e.origin })
                : t("Test record: excluded from reporting")}
            </span>
          )}
        </div>
        {testStatusAction && !readOnly && (
          <form action={testStatusAction} className="tt-form">
            <input type="hidden" name="enquiryId" value={e.id} />
            <input type="hidden" name="isTest" value={String(!e.test)} />
            <button type="submit" className="tt-button">
              {t(e.test ? "Restore to reporting" : "Mark as test")}
            </button>
          </form>
        )}
      </section>

      {f && (
        <section className="tt-card" id="follow-up">
          <div className="tt-panel-head">
            <h3 className="tt-h3">{t("Follow-up")}</h3>
            <span className={`tt-badge tt-followup-${f.state}`}>{t(LABELS.followUp[f.state])}</span>
          </div>
          <p className="tt-sub">{t("Where the team is with this lead. Who changed it and when is recorded.")}</p>
          {(f.contactedAt || f.completedAt) && (
            <dl className="tt-dl tt-followup-stamps">
              {f.contactedAt && (
                <>
                  <dt>{t("Contacted")}</dt>
                  <dd>{t("{when} by {who}", { when: formatDubaiDateTime(f.contactedAt), who: f.contactedBy ?? "—" })}</dd>
                </>
              )}
              {f.completedAt && (
                <>
                  <dt>{t("Completed")}</dt>
                  <dd>{t("{when} by {who}", { when: formatDubaiDateTime(f.completedAt), who: f.completedBy ?? "—" })}</dd>
                </>
              )}
            </dl>
          )}
          <form action={followUpAction} className="tt-form">
            <input type="hidden" name="enquiryId" value={e.id} />
            <fieldset disabled={readOnly || !followUpAction}>
              <div className="tt-followup-choices" role="radiogroup" aria-label={t("Follow-up")}>
                {FOLLOW_UP_STATES.map((s) => (
                  <label key={s} className="tt-followup-choice">
                    <input type="radio" name="followUpState" value={s} defaultChecked={f.state === s} />
                    <span>{t(LABELS.followUp[s])}</span>
                  </label>
                ))}
              </div>
              <label>
                {t("Note")}
                <textarea
                  name="followUpNote"
                  rows={3}
                  maxLength={2000}
                  defaultValue={f.note ?? ""}
                  placeholder={t("e.g. Called on 30 Nov, walkthrough booked for 3 Dec; contract sent")}
                />
              </label>
              {!readOnly && followUpAction && (
                <button type="submit" className="tt-button">
                  {t("Save follow-up")}
                </button>
              )}
            </fieldset>
          </form>
        </section>
      )}

      <section className="tt-card">
        <h3 className="tt-h3">{t("Qualification")}</h3>
        {!answered && (
          <ul className="tt-checklist">
            {criteria.checklist.map((item) => (
              <li key={item}>{t(item)}</li>
            ))}
          </ul>
        )}
        {notice && <p className="tt-notice" role="status">{notice}</p>}
        <form action={action} className="tt-form">
          <input type="hidden" name="enquiryId" value={e.id} />
          <fieldset disabled={readOnly}>
            {answered && (
              <>
                <input type="hidden" name="checklistCount" value={criteria.checklist.length} />
                <p className="tt-checklist-help">{t("Answer each point with Yes or No before marking the enquiry qualified or not qualified.")}</p>
                {criteria.checklist.map((item, i) => (
                  <fieldset key={item} className="tt-checklist-point">
                    <legend>{t(item)}</legend>
                    {(["yes", "no"] as const).map((answer) => (
                      <label key={answer} className="tt-check">
                        <input type="radio" name={`checklist_${i}`} value={answer} defaultChecked={r.checklist?.[i] === answer} />
                        {t(answer === "yes" ? "Yes" : "No")}
                      </label>
                    ))}
                  </fieldset>
                ))}
              </>
            )}
            <label>
              {t("Reviewer")}
              <select name="reviewer" defaultValue={r.reviewer ?? ""}>
                <option value="">{t("Unassigned")}</option>
                {reviewers.map((rv) => (
                  <option key={rv.email} value={rv.email}>
                    {rv.name ? `${rv.name} (${rv.email})` : rv.email}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("Role in the decision")}
              <select name="decisionRole" defaultValue={r.decisionRole}>
                {DECISION_ROLES.map((d) => (
                  <option key={d} value={d}>
                    {t(LABELS.decisionRole[d])}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t(criteria.fitLabel)}
              <select name="workflowFit" defaultValue={r.workflowFit}>
                {WORKFLOW_FITS.map((w) => (
                  <option key={w} value={w}>
                    {t(criteria.fitOptions[w])}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("Qualification status")}
              <select name="status" defaultValue={r.status}>
                {QUALIFICATION_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {t(LABELS.status[s])}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("Qualification reason")}
              <textarea name="reason" rows={3} defaultValue={r.reason ?? ""} maxLength={2000} />
            </label>
            <label className="tt-check">
              <input type="checkbox" name="salesConversationHeld" defaultChecked={r.salesConversationHeld} />
              {t("Sales conversation held")}
            </label>
            <input type="hidden" name="recordWalkthroughOutcome" value="true" />
            <label className="tt-check">
              <input type="checkbox" name="walkthroughHeld" defaultChecked={r.walkthroughHeld} />
              {t("Walkthrough held")}
            </label>
            <label>
              {t("Agreed next step")}
              <textarea name="agreedNextStep" rows={2} defaultValue={r.agreedNextStep ?? ""} maxLength={2000} />
            </label>
            {!readOnly && (
              <button type="submit" className="tt-button">
                {t("Save review")}
              </button>
            )}
          </fieldset>
        </form>
      </section>
    </div>
  );
}
