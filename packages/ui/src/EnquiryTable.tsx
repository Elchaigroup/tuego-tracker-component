import type { ReactNode } from "react";
import { LABELS, formatRequest, isGpuRequest, type City, type CompanySize, type EnquiryDetails, type FollowUpState, type QualificationStatus, type Workflow } from "@tuego/core";
import { formatDubaiDateTime } from "./format";
import { englishT, type Translate } from "./i18n";
import { CampaignStatusBadge, StatusBadge } from "./StatusBadge";

export interface EnquiryListItem {
  id: string;
  submittedAt: string;
  fullName: string;
  company: string;
  role: string | null;
  city: City | null;
  companySize: CompanySize | null;
  workflow: Workflow | null;
  /** The GPU capacity request (Center AI Vision form); null or omitted for walkthroughs. */
  details?: EnquiryDetails | null;
  utmCampaign: string | null;
  utmContent: string | null;
  status: QualificationStatus;
  reviewer: string | null;
  isSpam: boolean;
  repeatContact: boolean;
  contactEnquiryCount?: number;
  sample?: boolean;
  /** Automatic or manual test record. */
  test?: boolean;
  /** The team's follow-up with the lead. Omit to hide the column. */
  followUp?: FollowUpState;
  /** The synced campaign this enquiry's utm_campaign matched, with its platform status. */
  campaign?: { name: string; status: string | null } | null;
}

export interface EnquiryTableProps {
  enquiries: EnquiryListItem[];
  /** Where a row links to. Omit for a read-only table. */
  getHref?: (enquiry: EnquiryListItem) => string;
  /** Override the link element, e.g. a router Link. Defaults to <a>. */
  renderLink?: (href: string, children: ReactNode) => ReactNode;
  emptyMessage?: string;
  /** Buttons for a row (e.g. Remove), shown in a last column. Omit for none. */
  renderActions?: (enquiry: EnquiryListItem) => ReactNode;
  t?: Translate;
}

export function EnquiryTable({ enquiries, getHref, renderLink, emptyMessage, renderActions, t = englishT }: EnquiryTableProps) {
  const link = (e: EnquiryListItem, children: ReactNode) => {
    if (!getHref) return children;
    const href = getHref(e);
    return renderLink ? renderLink(href, children) : <a href={href}>{children}</a>;
  };
  if (enquiries.length === 0) return <p className="tt-empty">{emptyMessage ?? t("No enquiries match these filters.")}</p>;
  const showFollowUp = enquiries.some((e) => e.followUp);
  // City, size and workflow come from TUEGO's walkthrough form; the request from Center AI Vision's GPU form.
  const showWalkthrough = enquiries.some((e) => !e.details);
  const showRequest = enquiries.some((e) => e.details);
  return (
    <div className="tt-table-wrap">
      <table className="tt-table">
        <thead>
          <tr>
            <th>{t("Submitted")}</th>
            <th>{t("Contact")}</th>
            {showRequest && <th>{t("Request")}</th>}
            {showWalkthrough && (
              <>
                <th>{t("City")}</th>
                <th>{t("Size")}</th>
                <th>{t("Workflow")}</th>
              </>
            )}
            <th>{t("Campaign / creative")}</th>
            <th>{t("Status")}</th>
            {showFollowUp && <th>{t("Follow-up")}</th>}
            <th>{t("Reviewer")}</th>
            {renderActions && <th aria-label={t("Actions")} />}
          </tr>
        </thead>
        <tbody>
          {enquiries.map((e) => (
            <tr key={e.id} className={e.isSpam ? "tt-row-muted" : undefined}>
              <td className="tt-nowrap">{formatDubaiDateTime(e.submittedAt)}</td>
              <td>
                {link(e, <strong>{e.fullName}</strong>)}
                <div className="tt-sub">{[e.role, e.company].filter(Boolean).join(" · ")}</div>
                <div className="tt-tags">
                  {e.repeatContact && <span className="tt-tag">{t("Repeat contact")}</span>}
                  {e.isSpam && <span className="tt-tag tt-tag-warn">{t("Spam")}</span>}
                  {e.sample && <span className="tt-tag">{t("Sample data")}</span>}
                  {e.test && <span className="tt-tag tt-tag-warn">{t("Test record")}</span>}
                </div>
              </td>
              {showRequest && (
                <td>
                  {e.details ? (
                    <>
                      {formatRequest(e.details, t("from|start month"))}
                      <div className="tt-sub">{t(isGpuRequest(e.details) ? LABELS.orgType[e.details.org_type] : LABELS.form[e.details.kind])}</div>
                    </>
                  ) : (
                    <span className="tt-sub">—</span>
                  )}
                </td>
              )}
              {showWalkthrough && (
                <>
                  <td>{e.city ? t(LABELS.city[e.city]) : <span className="tt-sub">—</span>}</td>
                  <td>{e.companySize ?? <span className="tt-sub">—</span>}</td>
                  <td>{e.workflow ? t(LABELS.workflow[e.workflow]) : <span className="tt-sub">—</span>}</td>
                </>
              )}
              <td>
                {e.campaign ? (
                  <>
                    {e.campaign.name} <CampaignStatusBadge status={e.campaign.status} t={t} />
                    <div className="tt-sub">
                      {e.utmCampaign}
                      {e.utmContent ? ` / ${e.utmContent}` : ""}
                    </div>
                  </>
                ) : (
                  <>
                    {e.utmCampaign ?? <span className="tt-sub">{t("(none)")}</span>}
                    {e.utmContent && <div className="tt-sub">{e.utmContent}</div>}
                    {e.utmCampaign && <div className="tt-sub">{t("Not matched to a synced campaign")}</div>}
                  </>
                )}
              </td>
              <td>
                <StatusBadge status={e.status} t={t} />
              </td>
              {showFollowUp && <td>{e.followUp && <FollowUpBadge state={e.followUp} t={t} />}</td>}
              <td>{e.reviewer ?? <span className="tt-sub">—</span>}</td>
              {renderActions && <td className="tt-nowrap">{renderActions(e)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Not contacted / Contacted / Completed. */
export function FollowUpBadge({ state, t = englishT }: { state: FollowUpState; t?: Translate }) {
  return <span className={`tt-badge tt-followup-${state}`}>{t(LABELS.followUp[state])}</span>;
}
