import { Fragment, type ReactNode } from "react";
import { LABELS, ctr, type CampaignPerformance as CampaignRow, type PerformanceReport } from "@tuego/core";
import { cx, formatInt, formatMoney, formatPct } from "./format";
import { englishT, type Translate } from "./i18n";
import { CampaignStatusBadge } from "./StatusBadge";

export interface CampaignPerformanceProps {
  report: PerformanceReport;
  currency?: string;
  /** Show creative rows under each campaign. */
  showCreatives?: boolean;
  t?: Translate;
}

/** Spend, clicks, platform conversions, enquiries and cost per qualified enquiry by campaign and creative. */
export function CampaignPerformance({ report, currency = "USD", showCreatives = true, t = englishT }: CampaignPerformanceProps) {
  if (report.campaigns.length === 0) {
    return <p className="tt-empty">{t("No campaign data for this period. Connect a platform and run a sync.")}</p>;
  }
  return (
    <div className="tt-table-wrap">
      <table className="tt-table tt-num-table">
        <thead>
          <tr>
            <th>{t("Campaign / creative")}</th>
            <th>{t("Spend")}</th>
            <th>{t("Impr.")}</th>
            <th>{t("Clicks")}</th>
            <th>CTR</th>
            <th>{t("Video views")}</th>
            <th>{t("Platform conv.")}</th>
            {report.hasTraffic && <th>{t("Site sessions")}</th>}
            <th>{t("Enquiries")}</th>
            <th>{t("Unique contacts")}</th>
            <th>{t("Qualified contacts")}</th>
            <th>{t("Cost / qualified")}</th>
          </tr>
        </thead>
        <tbody>
          {report.campaigns.map((c) => (
            <Fragment key={c.key}>
              <Row
                name={
                  <>
                    <strong>{c.campaignName}</strong> <CampaignStatusBadge status={c.campaignStatus} t={t} />
                    <div className="tt-sub">
                      {t(LABELS.platform[c.platform])}
                      {c.utmCampaign ? ` · utm_campaign=${c.utmCampaign}` : ""}
                    </div>
                  </>
                }
                m={c}
                currency={currency}
                traffic={report.hasTraffic}
                t={t}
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
                    traffic={report.hasTraffic}
                    t={t}
                  />
                ))}
            </Fragment>
          ))}
        </tbody>
        <tfoot>
          <Row name={<strong>{t("Total (paid, matched)")}</strong>} m={report.totals} currency={currency} traffic={report.hasTraffic} t={t} />
        </tfoot>
      </table>
      <p className="tt-sub">
        {t("Cost per qualified enquiry = spend ÷ unique qualified contacts. Rows above the {benchmark} benchmark are highlighted.", {
          benchmark: formatMoney(report.benchmark, currency),
        })}{" "}
        {t(
          report.unattributed.enquiries === 1
            ? "{n} enquiry ({q} qualified) did not match a synced campaign and is not in these rows."
            : "{n} enquiries ({q} qualified) did not match a synced campaign and are not in these rows.",
          { n: report.unattributed.enquiries, q: report.unattributed.qualifiedContacts },
        )}
        {report.hasTraffic && ` ${t("{n} GA4 sessions came from other sources.", { n: formatInt(report.unattributed.sessions) })}`}
      </p>
    </div>
  );
}

type Metrics = Pick<
  CampaignRow,
  "spend" | "impressions" | "clicks" | "videoViews" | "platformConversions" | "sessions" | "enquiries" | "uniqueContacts" | "qualifiedContacts" | "costPerQualified" | "overBenchmark"
>;

function Row({ name, m, currency, nested, traffic, t }: { name: ReactNode; m: Metrics; currency: string; nested?: boolean; traffic?: boolean; t: Translate }) {
  return (
    <tr className={cx(nested && "tt-row-nested", m.overBenchmark && "tt-row-over")}>
      <td>{name}</td>
      <td>{formatMoney(m.spend, currency)}</td>
      <td>{formatInt(m.impressions)}</td>
      <td>{formatInt(m.clicks)}</td>
      <td>{formatPct(ctr(m.clicks, m.impressions))}</td>
      <td>{formatInt(m.videoViews)}</td>
      <td>{formatInt(Math.round(m.platformConversions * 100) / 100)}</td>
      {traffic && <td>{formatInt(m.sessions)}</td>}
      <td>{formatInt(m.enquiries)}</td>
      <td>{formatInt(m.uniqueContacts)}</td>
      <td>{formatInt(m.qualifiedContacts)}</td>
      <td className={cx(m.overBenchmark && "tt-text-over")}>
        {m.costPerQualified === null ? (m.overBenchmark ? t("No qualified yet") : "—") : formatMoney(m.costPerQualified, currency)}
      </td>
    </tr>
  );
}
