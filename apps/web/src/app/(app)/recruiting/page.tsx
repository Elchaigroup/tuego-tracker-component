import { Fragment, type ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LABELS, buildRecruitingReport, recruitingCampaignTag, recruitingLink, type RecruitingCounts, type RecruitingMetrics } from "@tuego/core";
import { CampaignStatusBadge, KpiStrip, formatInt, formatMoney, type Kpi } from "@tuego/ui";
import { getDb } from "@/db/client";
import { getBrandId } from "@/lib/brand";
import { brandEnv } from "@/lib/brands";
import { getT } from "@/lib/i18n";
import { PRESETS } from "@/components/PeriodControls";
import { loadRecruitingFigures } from "@/server/recruiting";
import { lastDays, loadDashboard } from "@/server/reporting";

export async function generateMetadata() {
  const { t } = await getT();
  return { title: t("Recruiting") };
}

const isDate = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

/**
 * Recruitment advertising, apart from the commercial campaigns: spend from the recruitment ad accounts, and
 * applications, shortlists and interviews as counts read from TUEGO. No commercial benchmark applies here.
 */
export default async function RecruitingPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; days?: string }> }) {
  const sp = await searchParams;
  if ((await getBrandId()) !== "recruiting") redirect(`/recruiting/enter?${new URLSearchParams(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === "string"))}`);
  const { t } = await getT();
  const days = PRESETS.find((d) => String(d) === sp.days) ?? 30;
  const custom = Boolean(isDate(sp.from) && isDate(sp.to));
  const range = custom ? { from: sp.from!, to: sp.to! } : lastDays(days);

  const [data, figures] = await Promise.all([
    loadDashboard(getDb("recruiting"), range, { includeUndeliveredAds: true, brand: "recruiting" }),
    loadRecruitingFigures(range),
  ]);
  const report = buildRecruitingReport(data.insights, figures?.openings ?? [], figures?.rows ?? [], data.sessions);
  const currency = data.currencies.length === 1 ? data.currencies[0]! : "USD";
  const money = (v: number | null) => (v == null ? t("Not calculable") : formatMoney(v, currency));
  const m = report.totals;
  const careersUrl = brandEnv("recruiting", "CAREERS_URL");

  const kpis: Kpi[] = [
    { label: t("Spend"), value: formatMoney(m.spend, currency) },
    { label: t("Saved applications"), value: formatInt(m.applications), hint: t("Unique applications saved in TUEGO") },
    { label: t("Shortlisted"), value: formatInt(m.shortlisted) },
    { label: t("Interviews held"), value: formatInt(m.interviewsHeld) },
    { label: t("Cost / qualified application"), value: money(m.costPerQualifiedApplication), hint: t("Spend ÷ shortlisted applications") },
    { label: t("Cost / interview held"), value: money(m.costPerInterviewHeld), hint: t("Spend ÷ interviews held") },
    { label: t("Platform conversions"), value: formatInt(Math.round(m.platformConversions)), hint: t("Reported by the ad platform. Not applications saved in TUEGO.") },
  ];

  const cells = (x: RecruitingMetrics) => (
    <>
      <td>{formatMoney(x.spend, currency)}</td>
      <td>{formatInt(x.clicks)}</td>
      <td>{formatInt(Math.round(x.platformConversions))}</td>
      <td>{formatInt(x.applications)}</td>
      <td>{formatInt(x.shortlisted)}</td>
      <td>{formatInt(x.interviewsHeld)}</td>
      <td>{money(x.costPerQualifiedApplication)}</td>
      <td>{money(x.costPerInterviewHeld)}</td>
    </>
  );
  const unattributedRow = (u: RecruitingCounts) => (
    <tr className="tt-row-nested">
      <td>{t("Unattributed")}</td>
      <td>—</td>
      <td>—</td>
      <td>—</td>
      <td>{formatInt(u.applications)}</td>
      <td>{formatInt(u.shortlisted)}</td>
      <td>{formatInt(u.interviewsHeld)}</td>
      <td>{t("Not calculable")}</td>
      <td>{t("Not calculable")}</td>
    </tr>
  );
  const campaignRows = (campaigns: (typeof report.roles)[number]["campaigns"]): ReactNode =>
    campaigns.map((c) => (
      <Fragment key={c.key}>
        <tr className="tt-row-nested">
          <td>
            {c.campaignName} <CampaignStatusBadge status={c.campaignStatus} t={t} />
            <div className="tt-sub">{t(LABELS.platform[c.platform])}</div>
          </td>
          {cells(c)}
        </tr>
        {c.creatives.map((a, i) => (
          <tr key={a.creativeId ?? i} className="tt-row-nested">
            <td className="tt-sub">↳ {a.creativeName}</td>
            {cells(a)}
          </tr>
        ))}
      </Fragment>
    ));

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>{t("Recruiting")}</h1>
          <p className="muted">
            {t("{from} – {to} · recruitment advertising only, separate from TUEGO and Center AI Vision campaigns", { from: range.from, to: range.to })}
          </p>
        </div>
        <form method="get" action="/recruiting" className="range">
          <nav className="chips" aria-label={t("Period")}>
            {PRESETS.map((d) => (
              <Link key={d} href={`/recruiting?days=${d}`} aria-current={!custom && d === days ? "true" : undefined}>
                {t("{n}D", { n: d })}
              </Link>
            ))}
          </nav>
          <input type="date" name="from" defaultValue={range.from} aria-label={t("From")} />
          <input type="date" name="to" defaultValue={range.to} aria-label={t("To")} />
          <button className="tt-button" type="submit">
            {t("Apply")}
          </button>
        </form>
      </div>

      {!figures && (
        <p className="banner banner-error">
          {t("Applications could not be read from TUEGO, so only ad spend is shown. Check RECRUITING_REPORT_URL and RECRUITING_REPORT_TOKEN.")}
        </p>
      )}

      <KpiStrip items={kpis} caption={t("Counts come from TUEGO's HR Work Floor without test records. No names, CVs, answers or scores reach the tracker.")} t={t} />

      <section className="tt-card">
        <h3 className="tt-h3">{t("By role, campaign and creative")}</h3>
        <div className="tt-table-wrap">
          <table className="tt-table tt-num-table">
            <thead>
              <tr>
                <th>{t("Role / campaign / creative")}</th>
                <th>{t("Spend")}</th>
                <th>{t("Clicks")}</th>
                <th>{t("Platform conv.")}</th>
                <th>{t("Saved applications")}</th>
                <th>{t("Shortlisted")}</th>
                <th>{t("Interviews held")}</th>
                <th>{t("Cost / qualified application")}</th>
                <th>{t("Cost / interview held")}</th>
              </tr>
            </thead>
            <tbody>
              {report.roles.map((role) => (
                <Fragment key={role.opening.id}>
                  <tr>
                    <td>
                      <strong>{role.opening.title}</strong>
                      {!role.opening.open && <span className="tt-sub"> · {t("closed")}</span>}
                      <div className="tt-sub">utm_campaign={recruitingCampaignTag(role.opening.slug)}</div>
                    </td>
                    {cells(role)}
                  </tr>
                  {campaignRows(role.campaigns)}
                  {role.unattributed.applications > 0 && unattributedRow(role.unattributed)}
                </Fragment>
              ))}
              {report.untagged.length > 0 && (
                <>
                  <tr>
                    <td colSpan={9}>
                      <strong>{t("Campaigns with no role tag")}</strong>
                      <div className="tt-sub">{t("Their spend is not counted for any role until the ad link carries the role's tag.")}</div>
                    </td>
                  </tr>
                  {campaignRows(report.untagged)}
                </>
              )}
            </tbody>
          </table>
        </div>
        {report.roles.length === 0 && report.untagged.length === 0 && <p className="tt-empty">{t("No recruiting campaigns or roles for this period.")}</p>}
        <p className="tt-sub">
          {t("Cost per qualified application = spend ÷ shortlisted applications. Cost per interview held = spend ÷ interviews that took place. With none, the cost is not calculable.")}
        </p>
      </section>

      <section className="tt-card">
        <h3 className="tt-h3">{t("Links by role and creative")}</h3>
        <p className="tt-sub">
          {t("Use the role's link as the ad's destination. It carries campaign tags only. Nothing here publishes an ad or changes a budget.")}
        </p>
        {!careersUrl ? (
          <p className="tt-empty">{t("Set RECRUITING_CAREERS_URL to the Careers page address to see the links.")}</p>
        ) : (
          <div className="tt-table-wrap">
            <table className="tt-table">
              <thead>
                <tr>
                  <th>{t("Role")}</th>
                  <th>{t("Creative")}</th>
                  <th>{t("Link")}</th>
                </tr>
              </thead>
              <tbody>
                {report.roles
                  .filter((role) => role.opening.open)
                  .flatMap((role) => {
                    const ads = [...role.campaigns, ...report.untagged].flatMap((c) => c.creatives.filter((a) => a.creativeId).map((a) => ({ platform: c.platform, id: a.creativeId!, name: a.creativeName })));
                    const list = ads.length ? ads : [{ platform: "meta" as const, id: "CREATIVE", name: t("(replace CREATIVE with the ad's own tag)") }];
                    return list.map((a) => (
                      <tr key={`${role.opening.id}:${a.platform}:${a.id}`}>
                        <td>{role.opening.title}</td>
                        <td>{a.name}</td>
                        <td>
                          <code>{recruitingLink(careersUrl, role.opening.slug, a.platform, a.id)}</code>
                        </td>
                      </tr>
                    ));
                  })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
