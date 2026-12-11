import { Fragment, type ReactNode } from "react";
import { LABELS, ctr, type CampaignPerformance as CampaignRow, type PerformanceReport } from "@tuego/core";
import { cx, formatInt, formatMoney, formatPct } from "./format";
import { englishT, type Translate } from "./i18n";
import { AdName } from "./AdPreview";
import { AdDatesLine } from "./AdDates";
import { AdStatusBadge, CampaignStatusBadge } from "./StatusBadge";

export interface CampaignPerformanceProps {
  report: PerformanceReport;
  currency?: string;
  /** Show creative rows under each campaign. */
  showCreatives?: boolean;
  showTotals?: boolean;
  t?: Translate;
}

/** Spend, clicks, platform conversions, enquiries and cost per qualified enquiry by campaign and creative. */
export function CampaignPerformance({ report, currency = "AED", showCreatives = true, showTotals = true, t = englishT }: CampaignPerformanceProps) {
  if (report.campaigns.length === 0) {
    return <p className="tt-empty">{t("No campaign data for this period. Connect a platform and run a sync.")}</p>;
  }
  const adIds = new Set<string>();
  if (showCreatives) {
    for (const campaign of report.campaigns) {
      for (const ad of campaign.creatives) {
        if (ad.creativeId) adIds.add(`${campaign.platform}:${ad.creativeId}`);
      }
    }
  }
  return (
    <div className="tt-table-wrap">
      {showCreatives && <p className="tt-sub">{t(adIds.size === 1 ? "{n} ad" : "{n} ads", { n: formatInt(adIds.size) })}</p>}
      <table className="tt-table tt-num-table">
        <thead>
          <tr>
            <th>{t("Campaign / ad")}</th>
            <th>{t("Spend")}</th>
            <th>{t("Impr.")}</th>
            <th>{t("Clicks")}</th>
            <th>CTR</th>
            <th>{t("Outbound clicks")}</th>
            <th>{t("Landing page views")}</th>
            <th>{t("Video views")}</th>
            <th>{t("Platform conv.")}</th>
            <th>{t("GA4 sessions")}</th>
            <th>{t("Enquiries")}</th>
            <th>{t("Unique contacts")}</th>
            <th>{t("Qualified contacts")}</th>
            <th>{t("Walkthroughs held")}</th>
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
                    <AdDatesLine dates={c.dates} kind="campaign" id={c.campaignId} t={t} />
                  </>
                }
                m={c}
                currency={currency}
                t={t}
              />
              {showCreatives &&
                c.creatives.map((cr, i) => (
                  <Row
                    key={`${c.key}:${cr.creativeId ?? i}`}
                    nested
                    name={
                      <>
                        <AdName name={<>{cr.creativeName} <AdStatusBadge status={cr.status} t={t} /></>} preview={cr.preview} platform={c.platform} t={t} />
                        {cr.utmContent && <div className="tt-sub">utm_content={cr.utmContent}</div>}
                        {cr.creativeId && <AdDatesLine dates={cr.dates} kind="ad" id={cr.creativeId} t={t} />}
                      </>
                    }
                    m={cr}
                    currency={currency}
                    t={t}
                  />
                ))}
            </Fragment>
          ))}
        </tbody>
        {showTotals && (
          <tfoot>
            <Row name={<strong>{t("Total (paid, matched)")}</strong>} m={report.totals} currency={currency} t={t} />
          </tfoot>
        )}
      </table>
      <p className="tt-sub">
        {t("Cost per qualified enquiry = spend ÷ unique qualified contacts. A dash means the metric is unavailable.")}{" "}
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
  "spend" | "impressions" | "clicks" | "videoViews" | "platformConversions" | "outboundClicks" | "landingPageViews" | "measuredSessions" | "walkthroughsHeld" | "enquiries" | "uniqueContacts" | "qualifiedContacts" | "costPerQualified"
>;

/** A count, or a dash that says on hover why there is no number. */
function orWhy(value: number | null | undefined, why: string): ReactNode {
  return value == null ? <span title={why} aria-label={why}>—</span> : formatInt(value);
}

function Row({ name, m, currency, nested, t }: { name: ReactNode; m: Metrics; currency: string; nested?: boolean; t: Translate }) {
  return (
    <tr className={cx(nested && "tt-row-nested")}>
      <td>{name}</td>
      <td>{formatMoney(m.spend, currency)}</td>
      <td>{formatInt(m.impressions)}</td>
      <td>{formatInt(m.clicks)}</td>
      <td>{formatPct(ctr(m.clicks, m.impressions) ?? 0)}</td>
      <td>{orWhy(m.outboundClicks, t("Not reported by this platform"))}</td>
      <td>{orWhy(m.landingPageViews, t("Not reported by this platform"))}</td>
      <td>{formatInt(m.videoViews)}</td>
      <td>{formatInt(Math.round(m.platformConversions * 100) / 100)}</td>
      <td>{orWhy(m.measuredSessions, t("No GA4 sessions with this campaign's utm tags"))}</td>
      <td>{formatInt(m.enquiries)}</td>
      <td>{formatInt(m.uniqueContacts)}</td>
      <td>{formatInt(m.qualifiedContacts)}</td>
      <td>{formatInt(m.walkthroughsHeld)}</td>
      <td>
        {m.costPerQualified === null ? t("Not calculable") : formatMoney(m.costPerQualified, currency)}
      </td>
    </tr>
  );
}
