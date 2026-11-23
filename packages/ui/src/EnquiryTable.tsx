import type { ReactNode } from "react";
import { LABELS, type City, type CompanySize, type QualificationStatus, type Workflow } from "@tuego/core";
import { formatDateTime } from "./format";
import { CampaignStatusBadge, StatusBadge } from "./StatusBadge";

export interface EnquiryListItem {
  id: string;
  submittedAt: string;
  fullName: string;
  company: string;
  role: string;
  city: City;
  companySize: CompanySize;
  workflow: Workflow;
  utmCampaign: string | null;
  utmContent: string | null;
  status: QualificationStatus;
  reviewer: string | null;
  isSpam: boolean;
  repeatContact: boolean;
  contactEnquiryCount?: number;
  sample?: boolean;
  /** From a preview deployment. */
  test?: boolean;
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
}

export function EnquiryTable({ enquiries, getHref, renderLink, emptyMessage = "No enquiries match these filters." }: EnquiryTableProps) {
  const link = (e: EnquiryListItem, children: ReactNode) => {
    if (!getHref) return children;
    const href = getHref(e);
    return renderLink ? renderLink(href, children) : <a href={href}>{children}</a>;
  };
  if (enquiries.length === 0) return <p className="tt-empty">{emptyMessage}</p>;
  return (
    <div className="tt-table-wrap">
      <table className="tt-table">
        <thead>
          <tr>
            <th>Submitted</th>
            <th>Contact</th>
            <th>City</th>
            <th>Size</th>
            <th>Workflow</th>
            <th>Campaign / creative</th>
            <th>Status</th>
            <th>Reviewer</th>
          </tr>
        </thead>
        <tbody>
          {enquiries.map((e) => (
            <tr key={e.id} className={e.isSpam ? "tt-row-muted" : undefined}>
              <td className="tt-nowrap">{formatDateTime(e.submittedAt)}</td>
              <td>
                {link(e, <strong>{e.fullName}</strong>)}
                <div className="tt-sub">
                  {e.role} · {e.company}
                </div>
                <div className="tt-tags">
                  {e.repeatContact && <span className="tt-tag">Repeat contact</span>}
                  {e.isSpam && <span className="tt-tag tt-tag-warn">Spam</span>}
                  {e.sample && <span className="tt-tag">Sample data</span>}
                  {e.test && <span className="tt-tag tt-tag-warn">Test (preview)</span>}
                </div>
              </td>
              <td>{LABELS.city[e.city]}</td>
              <td>{e.companySize}</td>
              <td>{LABELS.workflow[e.workflow]}</td>
              <td>
                {e.campaign ? (
                  <>
                    {e.campaign.name} <CampaignStatusBadge status={e.campaign.status} />
                    <div className="tt-sub">
                      {e.utmCampaign}
                      {e.utmContent ? ` / ${e.utmContent}` : ""}
                    </div>
                  </>
                ) : (
                  <>
                    {e.utmCampaign ?? <span className="tt-sub">(none)</span>}
                    {e.utmContent && <div className="tt-sub">{e.utmContent}</div>}
                    {e.utmCampaign && <div className="tt-sub">Not matched to a synced campaign</div>}
                  </>
                )}
              </td>
              <td>
                <StatusBadge status={e.status} />
              </td>
              <td>{e.reviewer ?? <span className="tt-sub">—</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
