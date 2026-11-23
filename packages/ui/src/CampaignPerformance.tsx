import { Fragment, type ReactNode } from "react";
import { LABELS, ctr, type CampaignPerformance as CampaignRow, type PerformanceReport } from "@tuego/core";
import { cx, formatInt, formatMoney, formatPct } from "./format";

export interface CampaignPerformanceProps {
  report: PerformanceReport;
  currency?: string;
  /** Show creative rows under each campaign. */
  showCreatives?: boolean;
}

/** Spend, clicks, platform conversions, enquiries and cost per qualified enquiry by campaign and creative. */
export function CampaignPerformance({ report, currency = "USD", showCreatives = true }: CampaignPerformanceProps) {
  if (report.campaigns.length === 0) {
    return <p className="tt-empty">No campaign data for this period. Connect a platform and run a sync.</p>;
  }
  return (
    <div className="tt-table-wrap">
      <table className="tt-table tt-num-table">
        <thead>
          <tr>
            <th>Campaign / creative</th>
            <th>Spend</th>
            <th>Impr.</th>
            <th>Clicks</th>
            <th>CTR</th>
            <th>Platform conv.</th>
            <th>Enquiries</th>
            <th>Unique contacts</th>
            <th>Qualified contacts</th>
            <th>Cost / qualified</th>
          </tr>
        </thead>
        <tbody>
          {report.campaigns.map((c) => (
            <Fragment key={c.key}>
              <Row
                name={
                  <>
                    <strong>{c.campaignName}</strong>
                    <div className="tt-sub">
                      {LABELS.platform[c.platform]}
                      {c.utmCampaign ? ` · utm_campaign=${c.utmCampaign}` : ""}
                    </div>
                  </>
                }
                m={c}
                currency={currency}
              />
              {showCreatives &&
                c.creatives.map((cr, i) => (
                  <Row
                    key={`${c.key}:${cr.creativeId ?? i}`}
                    nested
                    name={
                      <>
                        {cr.creativeName}
                        {cr.utmContent && <div className="tt-sub">utm_content={cr.utmContent}</div>}
                      </>
                    }
                    m={cr}
                    currency={currency}
                  />
                ))}
            </Fragment>
          ))}
        </tbody>
        <tfoot>
          <Row name={<strong>Total (paid, matched)</strong>} m={report.totals} currency={currency} />
        </tfoot>
      </table>
      <p className="tt-sub">
        Cost per qualified enquiry = spend ÷ unique qualified contacts. Rows above the {formatMoney(report.benchmark, currency)} benchmark are
        highlighted. {report.unattributed.enquiries} enquir{report.unattributed.enquiries === 1 ? "y" : "ies"} (
        {report.unattributed.qualifiedContacts} qualified) did not match a synced campaign and are not in these rows.
      </p>
    </div>
  );
}

type Metrics = Pick<
  CampaignRow,
  "spend" | "impressions" | "clicks" | "platformConversions" | "enquiries" | "uniqueContacts" | "qualifiedContacts" | "costPerQualified" | "overBenchmark"
>;

function Row({ name, m, currency, nested }: { name: ReactNode; m: Metrics; currency: string; nested?: boolean }) {
  return (
    <tr className={cx(nested && "tt-row-nested", m.overBenchmark && "tt-row-over")}>
      <td>{name}</td>
      <td>{formatMoney(m.spend, currency)}</td>
      <td>{formatInt(m.impressions)}</td>
      <td>{formatInt(m.clicks)}</td>
      <td>{formatPct(ctr(m.clicks, m.impressions))}</td>
      <td>{formatInt(Math.round(m.platformConversions * 100) / 100)}</td>
      <td>{formatInt(m.enquiries)}</td>
      <td>{formatInt(m.uniqueContacts)}</td>
      <td>{formatInt(m.qualifiedContacts)}</td>
      <td className={cx(m.overBenchmark && "tt-text-over")}>
        {m.costPerQualified === null ? (m.overBenchmark ? "No qualified yet" : "—") : formatMoney(m.costPerQualified, currency)}
      </td>
    </tr>
  );
}
