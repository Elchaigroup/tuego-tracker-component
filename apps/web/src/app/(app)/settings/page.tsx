import Link from "next/link";
import { PLATFORMS, LABELS } from "@tuego/core";
import { AnalyticsStatusCard, CampaignStatusBadge, ConnectorStatusCard, ReviewerList, campaignState, formatDateTime, type Translate } from "@tuego/ui";
import { getDb } from "@/db/client";
import { brandDb } from "@/lib/brand";
import { schema } from "@/db/client";
import { env, redirectUri } from "@/lib/env";
import { getT } from "@/lib/i18n";
import { isHr } from "@/lib/hr";
import { requireUser } from "@/lib/session";
import { ga4Status } from "@/server/analytics";
import { listConnections, platformState } from "@/server/connections";
import { listCampaignMappings } from "@/server/reporting";
import { listReviewers } from "@/server/reviewers";
import { recentJobs } from "@/server/sync-service";
import {
  addReviewerAction,
  chooseAccountAction,
  disconnectAction,
  createSiteAction,
  setCampaignUtmAction,
  syncAnalyticsAction,
  syncNowAction,
  toggleReviewerAction,
} from "./actions";
import { saveCompanyAction } from "../companies/actions";

export async function generateMetadata() {
  const { t } = await getT();
  return { title: t("Settings") };
}

// Active campaigns first, then paused, then ended.
const STATE_ORDER = { active: 0, paused: 1, unknown: 2, ended: 3 } as const;

const NOTES: Record<string, string> = {
  linkedin: "Reads campaign and creative analytics (r_ads, r_ads_reporting).",
  google_ads: "Reads ad-level metrics with GAQL (adwords scope + developer token).",
  meta: "Built but switched off for this release (META_ENABLED=false). Meta tagging is off.",
  tiktok: "Reads campaigns, ads and a daily ad report (TikTok API for Business: ad account, ads read and reporting permissions).",
  microsoft_ads: "Reads campaigns, ads and a daily ad performance report (msads.manage scope + developer token).",
};

/** Translate a sentence, then show its {placeholders} as inline code (technical tokens stay untranslated). */
function withCode(t: Translate, text: string, code: Record<string, string>) {
  return t(text)
    .split(/\{(\w+)\}/)
    .map((part, i) => (i % 2 === 1 ? <code key={i}>{code[part] ?? part}</code> : part));
}

export default async function SettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const { t } = await getT();
  const isAdmin = user.role === "admin";
  const hr = isHr();
  const { db, brandId, brand } = await brandDb();
  const [reviewers, connections, jobs, campaigns, sites, ga4] = await Promise.all([
    // Reviewers (sign-in) are shared by every brand.
    listReviewers(getDb()),
    listConnections(db),
    recentJobs(db, 20),
    listCampaignMappings(db),
    db.select().from(schema.sites),
    ga4Status(db, brandId),
  ]);

  return (
    <div className="stack">
      <div>
        <h1>{t("Settings")}</h1>
        {!hr && <p className="tt-sub">{t("Ad accounts, GA4, website and campaign tags for {brand}. Reviewers are shared by every brand.", { brand: brand.name })}</p>}
      </div>
      {sp.error && <p className="banner banner-error">{t("Something went wrong: {error}.", { error: sp.error.replace(/_/g, " ") })}</p>}
      {sp.connected && (
        <p className="banner">{t("{platform} connected.", { platform: LABELS.platform[sp.connected as keyof typeof LABELS.platform] ?? sp.connected })}</p>
      )}
      {sp.synced === "ga4" && <p className="banner">{t("GA4 sync finished: {status}.", { status: t(sp.job ?? "") })}</p>}
      {sp.synced && sp.synced !== "ga4" && <p className="banner">{t("Sync finished: {status}.", { status: t(sp.job ?? "") })}</p>}

      {sp.added && <p className="banner">{t("{brand} is added. Its pages are ready; fill in its details and connect its accounts below.", { brand: brand.name })}</p>}
      {sp.saved === "company" && <p className="banner">{t("Company details saved.")}</p>}
      {sp.saved === "site" && <p className="banner">{t("Website key saved. Give it to the website; it is in the list below.")}</p>}

      {!hr && (
        <section className="tt-card" id="company">
          <div className="tt-panel-head">
            <h3 className="tt-h3">{t("Company")}</h3>
            {brand.logo && <img className="company-logo-preview" src={brand.logo} alt="" />}
          </div>
          {brand.added ? (
            <form action={saveCompanyAction} className="tt-form">
              <label>
                {t("Company name")}
                <input name="name" required maxLength={60} defaultValue={brand.name} disabled={!isAdmin} />
              </label>
              <label>
                {t("Logo")}
                <input type="file" name="logo" accept="image/png,image/jpeg,image/webp" disabled={!isAdmin} />
                <span className="tt-sub">{t("PNG, JPEG or WebP, up to 800 KB. Leave empty to keep the current logo.")}</span>
              </label>
              <label>
                {t("What the company sells, and to whom")}
                <textarea name="about" rows={3} maxLength={1000} defaultValue={brand.about === brand.name ? "" : brand.about} disabled={!isAdmin} placeholder={t("e.g. B2B software for UAE retailers, advertised on Meta and Google Ads")} />
                <span className="tt-sub">{t("Ask and Insights read this to understand the numbers.")}</span>
              </label>
              <label>
                {t("Where its enquiries come from")}
                <input name="website" maxLength={200} defaultValue={brand.website} disabled={!isAdmin} placeholder={t("e.g. the example.com contact form")} />
              </label>
              <label>
                {t("Google Analytics property ID")}
                <input name="ga4PropertyId" inputMode="numeric" pattern="[0-9]*" maxLength={20} defaultValue={brand.settings?.GA4_PROPERTY_ID ?? ""} disabled={!isAdmin} placeholder="123456789" />
                <span className="tt-sub">
                  {ga4.serviceAccountEmail
                    ? withCode(t, "In Google Analytics, add {email} as a Viewer on this property.", { email: ga4.serviceAccountEmail })
                    : t("In Google Analytics, add the tracker's service account as a Viewer on this property.")}
                </span>
              </label>
              <label className="tt-check">
                <input type="checkbox" name="morningAnalysis" defaultChecked={brand.morningAnalysis === true} disabled={!isAdmin} />
                {t("Daily analysis at 05:00 (Insights). Turn on once the company has ads running.")}
              </label>
              {isAdmin && (
                <div className="tt-form-inline">
                  <button className="tt-button" type="submit">
                    {t("Save company")}
                  </button>
                </div>
              )}
            </form>
          ) : (
            <p className="tt-sub">{t("{brand} is built into the tracker; its name, logo and Google Analytics are set by a developer.", { brand: brand.name })}</p>
          )}
          <p className="tt-sub">{t("Ad accounts: Data sources below. Website forms: Sites that can post enquiries.")}</p>
        </section>
      )}

      {!hr && <ReviewerList
        reviewers={reviewers}
        allowedDomain={env.allowedEmailDomain()}
        addAction={isAdmin ? addReviewerAction : undefined}
        toggleAction={isAdmin ? toggleReviewerAction : undefined}
        t={t}
      />}

      <section id="sources">
        <h2 className="tt-h2" style={{ marginBottom: 10 }}>{t("Data sources")}</h2>
        {hr && <p className="hr-mut" style={{ marginBottom: 12 }}>HR uses the same ad logins as marketing, kept up to date automatically. There is nothing to connect here: to renew a login, reconnect it in marketing.</p>}
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))" }}>
          {PLATFORMS.map((p) => {
            const c = connections.find((x) => x.platform === p) ?? null;
            const last = jobs.find((j) => (j.params as { platform?: string } | null)?.platform === p);
            return (
              <div key={p}>
                <ConnectorStatusCard
                  platform={p}
                  state={platformState(p, c)}
                  accountName={c?.accountName}
                  accountId={c?.accountId}
                  connectedBy={hr ? (c ? "Marketing's connection" : null) : c?.connectedBy}
                  tokenExpiresAt={hr ? null : c?.tokenExpiresAt}
                  lastSync={last ? { status: last.status, finishedAt: last.finishedAt, error: last.error, insightRows: (last.result as { insightRows?: number } | null)?.insightRows } : null}
                  connectHref={isAdmin && !hr ? `/api/connect/${p}` : undefined}
                  syncAction={isAdmin ? syncNowAction : undefined}
                  disconnectAction={isAdmin && !hr ? disconnectAction : undefined}
                  note={hr ? undefined : `${t(NOTES[p]!)} ${t("Redirect URI: {uri}", { uri: redirectUri(p) })}`}
                  t={t}
                />
                {isAdmin && c && (c.availableAccounts?.length ?? 0) > 1 && (
                  <form action={chooseAccountAction} className="tt-card tt-form tt-form-inline" style={{ marginTop: 8 }}>
                    <input type="hidden" name="platform" value={p} />
                    <label>
                      {t("Ad account to sync")}
                      <select name="accountId" defaultValue={c.accountId ?? ""}>
                        <option value="" disabled>
                          {t("Choose…")}
                        </option>
                        {c.availableAccounts!.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name} ({a.id})
                          </option>
                        ))}
                      </select>
                    </label>
                    <button className="tt-button" type="submit">
                      {t("Use this account")}
                    </button>
                  </form>
                )}
              </div>
            );
          })}
          {!hr && <AnalyticsStatusCard
            state={ga4.state}
            propertyId={ga4.propertyId}
            serviceAccountEmail={ga4.serviceAccountEmail}
            keyError={ga4.keyError}
            lastSync={
              ga4.lastJob
                ? { status: ga4.lastJob.status, finishedAt: ga4.lastJob.finishedAt, error: ga4.lastJob.error, rows: (ga4.lastJob.result as { rows?: number } | null)?.rows }
                : null
            }
            syncAction={isAdmin ? syncAnalyticsAction : undefined}
            t={t}
          />}
        </div>
      </section>

      {!hr && <section className="tt-card">
        <h3 className="tt-h3">{t("Campaign matching")}</h3>
        <p className="tt-sub">
          {t("Status comes from each platform at the last sync (Active, Paused, or Ended for completed, archived or removed campaigns).")}{" "}
          {withCode(t, "Enquiries are matched to campaigns by {campaign} and to creatives by {content}.", { campaign: "utm_campaign", content: "utm_content" })}{" "}
          {t(
            "A campaign matches automatically: the tags its ads use (read from their landing URLs at every sync), its platform ID, or its name, case-insensitive. Set a tag below only to override.",
          )}{" "}
          {withCode(t, "Creatives match the same way with {content}.", { content: "utm_content" })}{" "}
          {withCode(t, "Tip: ID tags such as {tag} in Meta or LinkedIn URL tracking always match with no setup.", { tag: "utm_campaign={{campaign.id}}" })}
        </p>
        {campaigns.length === 0 ? (
          <p className="tt-empty">{t("No campaigns synced yet.")}</p>
        ) : (
          <div className="tt-table-wrap">
            <table className="tt-table">
              <thead>
                <tr>
                  <th>{t("Platform")}</th>
                  <th>{t("Status")}</th>
                  <th>{t("Campaign")}</th>
                  <th>ID</th>
                  <th>{t("Detected from ads")}</th>
                  <th>{t("Override tag")}</th>
                </tr>
              </thead>
              <tbody>
                {[...campaigns]
                  .sort((x, y) => STATE_ORDER[campaignState(x.status)] - STATE_ORDER[campaignState(y.status)])
                  .map((c) => (
                  <tr key={`${c.platform}:${c.id}`}>
                    <td>{LABELS.platform[c.platform]}</td>
                    <td>
                      <CampaignStatusBadge status={c.status} t={t} />
                    </td>
                    <td>
                      {c.name}
                      {c.isSample && <span className="tt-tag"> {t("Sample data")}</span>}
                    </td>
                    <td>
                      <code>{c.id}</code>
                    </td>
                    <td>{c.detectedUtmCampaign?.length ? c.detectedUtmCampaign.map((t) => <code key={t}>{t} </code>) : <span className="muted">—</span>}</td>
                    <td>
                      {isAdmin ? (
                        <form action={setCampaignUtmAction} className="tt-form-inline" style={{ marginTop: 0 }}>
                          <input type="hidden" name="platform" value={c.platform} />
                          <input type="hidden" name="id" value={c.id} />
                          <input name="utmCampaign" defaultValue={c.utmCampaign ?? ""} placeholder={t("(automatic)")} />
                          <button className="tt-button tt-button-ghost" type="submit">
                            {t("Save")}
                          </button>
                        </form>
                      ) : (
                        (c.utmCampaign ?? "—")
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>}

      {!hr && <>
      <section className="tt-card">
        <div className="tt-panel-head">
          <h3 className="tt-h3">{t("Replies and team API")}</h3>
          <Link href="/settings/replies" className="tt-link-quiet">
            {t("Open →")}
          </Link>
        </div>
        <p className="tt-sub">{t("The reply the mail team sends each client, by topic, and the API keys their system uses to read new enquiries.")}</p>
      </section>

      <section className="tt-card" id="sites">
        <h3 className="tt-h3">{t("Sites that can post enquiries")}</h3>
        <p className="tt-sub">
          {t("The site key is public (it ships in the site's JavaScript). Browsers may only post from the listed origins.")}{" "}
        </p>
        {isAdmin && (
          <form action={createSiteAction} className="tt-form tt-form-inline">
            <label>
              {t("Website address")}
              <input name="slug" required placeholder="example.com" />
            </label>
            <label>
              {t("Allowed origins")}
              <input name="origins" required placeholder="https://example.com https://www.example.com" />
            </label>
            <button className="tt-button" type="submit">
              {t("Create website key")}
            </button>
          </form>
        )}
        <div className="tt-table-wrap">
          <table className="tt-table">
            <thead>
              <tr>
                <th>{t("Site")}</th>
                <th>{t("Site key")}</th>
                <th>{t("Allowed origins")}</th>
                <th>{t("Status")}</th>
              </tr>
            </thead>
            <tbody>
              {sites.map((s) => (
                <tr key={s.id}>
                  <td>{s.name}</td>
                  <td>
                    <code>{s.siteKey}</code>
                  </td>
                  <td>{s.allowedOrigins.join(", ")}</td>
                  <td>{s.active ? t("Active") : t("Inactive")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      </>}

      <section className="tt-card">
        <h3 className="tt-h3">{t("Recent sync jobs")}</h3>
        {jobs.length === 0 ? (
          <p className="tt-empty">{t("No jobs yet. The daily sync runs at 03:00 UTC.")}</p>
        ) : (
          <div className="tt-table-wrap">
            <table className="tt-table">
              <thead>
                <tr>
                  <th>{t("Started")}</th>
                  <th>{t("Kind")}</th>
                  <th>{t("Platform")}</th>
                  <th>{t("Trigger")}</th>
                  <th>{t("Status")}</th>
                  <th>{t("Detail")}</th>
                </tr>
              </thead>
              <tbody>
                {jobs.map((j) => (
                  <tr key={j.id}>
                    <td>{formatDateTime(j.startedAt)}</td>
                    <td>{j.kind}</td>
                    <td>{(j.params as { platform?: string; source?: string } | null)?.platform ?? (j.params as { source?: string } | null)?.source ?? "—"}</td>
                    <td>
                      {j.trigger}
                      {j.createdBy && <div className="tt-sub">{j.createdBy}</div>}
                    </td>
                    <td>{t(j.status)}</td>
                    <td className="tt-sub">{j.error ? t(j.error) : j.result ? JSON.stringify(j.result) : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
