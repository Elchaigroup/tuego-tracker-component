import Link from "next/link";
import { redirect } from "next/navigation";
import { buildRecruitingReport, recruitingLink } from "@tuego/core";
import { KpiStrip, formatInt, formatMoney, type Kpi } from "@tuego/ui";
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

  const share = (part: number, of: number) => (of ? ` (${Math.round((part / of) * 100)}%)` : "");
  const untaggedSpend = report.untagged.reduce((sum, c) => sum + c.spend, 0);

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
        <h3 className="tt-h3">{t("By role")}</h3>
        <div className="tt-table-wrap">
          <table className="tt-table tt-num-table">
            <thead>
              <tr>
                <th>{t("Role")}</th>
                <th>{t("Saved applications")}</th>
                <th>{t("Unattributed")}</th>
                <th>{t("Shortlisted")}</th>
                <th>{t("Interviews held")}</th>
                <th>{t("Spend")}</th>
                <th>{t("Cost / qualified application")}</th>
                <th>{t("Cost / interview held")}</th>
              </tr>
            </thead>
            <tbody>
              {report.roles.map((role) => (
                <tr key={role.opening.id}>
                  <td>
                    <strong>{role.opening.title}</strong>
                    <div className="tt-sub">{role.opening.open ? t("Open") : t("Closed")}</div>
                  </td>
                  <td>{formatInt(role.applications)}</td>
                  <td>{formatInt(role.unattributed.applications)}</td>
                  <td>
                    {formatInt(role.shortlisted)}
                    {share(role.shortlisted, role.applications)}
                  </td>
                  <td>
                    {formatInt(role.interviewsHeld)}
                    {share(role.interviewsHeld, role.shortlisted)}
                  </td>
                  <td>{formatMoney(role.spend, currency)}</td>
                  <td>{money(role.costPerQualifiedApplication)}</td>
                  <td>{money(role.costPerInterviewHeld)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {report.roles.length === 0 && <p className="tt-empty">{t("No roles for this period.")}</p>}
        {untaggedSpend > 0 && (
          <p className="tt-sub">
            {t("{spend} was spent on ads whose link names no role ({campaigns}). It is in the total and in no role's cost.", {
              spend: formatMoney(untaggedSpend, currency),
              campaigns: report.untagged.map((c) => c.campaignName).join(", "),
            })}
          </p>
        )}
        <p className="tt-sub">
          {t("Unattributed = applications that came without a recruitment ad link. Shortlisted shows its share of applications; interviews held, its share of shortlisted. Cost per qualified application = spend ÷ shortlisted. Cost per interview held = spend ÷ interviews that took place. With none, the cost is not calculable.")}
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
