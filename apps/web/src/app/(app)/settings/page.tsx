import { PLATFORMS, LABELS } from "@tuego/core";
import { AnalyticsStatusCard, CampaignStatusBadge, ConnectorStatusCard, ReviewerList, campaignState, formatDateTime } from "@tuego/ui";
import { getDb } from "@/db/client";
import { schema } from "@/db/client";
import { env, redirectUri } from "@/lib/env";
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
  setCampaignUtmAction,
  syncAnalyticsAction,
  syncNowAction,
  toggleReviewerAction,
} from "./actions";

export const metadata = { title: "Settings" };

// Active campaigns first, then paused, then ended.
const STATE_ORDER = { active: 0, paused: 1, unknown: 2, ended: 3 } as const;

const NOTES: Record<string, string> = {
  linkedin: "Reads campaign and creative analytics (r_ads, r_ads_reporting).",
  google_ads: "Reads ad-level metrics with GAQL (adwords scope + developer token).",
  meta: "Built but switched off for this release (META_ENABLED=false). Meta tagging is off.",
};

export default async function SettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const isAdmin = user.role === "admin";
  const db = getDb();
  const [reviewers, connections, jobs, campaigns, sites, ga4] = await Promise.all([
    listReviewers(db),
    listConnections(db),
    recentJobs(db, 20),
    listCampaignMappings(db),
    db.select().from(schema.sites),
    ga4Status(db),
  ]);

  return (
    <div className="stack">
      <h1>Settings</h1>
      {sp.error && <p className="banner banner-error">Something went wrong: {sp.error.replace(/_/g, " ")}.</p>}
      {sp.connected && <p className="banner">{LABELS.platform[sp.connected as keyof typeof LABELS.platform] ?? sp.connected} connected.</p>}
      {sp.synced === "ga4" && <p className="banner">GA4 sync finished: {sp.job}.</p>}
      {sp.synced && sp.synced !== "ga4" && <p className="banner">Sync finished: {sp.job}.</p>}

      <ReviewerList
        reviewers={reviewers}
        allowedDomain={env.allowedEmailDomain()}
        addAction={isAdmin ? addReviewerAction : undefined}
        toggleAction={isAdmin ? toggleReviewerAction : undefined}
      />

      <section id="sources">
        <h2 className="tt-h2" style={{ marginBottom: 10 }}>Data sources</h2>
        <div className="grid">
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
                  connectedBy={c?.connectedBy}
                  tokenExpiresAt={c?.tokenExpiresAt}
                  lastSync={last ? { status: last.status, finishedAt: last.finishedAt, error: last.error, insightRows: (last.result as { insightRows?: number } | null)?.insightRows } : null}
                  connectHref={isAdmin ? `/api/connect/${p}` : undefined}
                  syncAction={isAdmin ? syncNowAction : undefined}
                  disconnectAction={isAdmin ? disconnectAction : undefined}
                  note={`${NOTES[p]} Redirect URI: ${redirectUri(p)}`}
                />
                {isAdmin && c && (c.availableAccounts?.length ?? 0) > 1 && (
                  <form action={chooseAccountAction} className="tt-card tt-form tt-form-inline" style={{ marginTop: 8 }}>
                    <input type="hidden" name="platform" value={p} />
                    <label>
                      Ad account to sync
                      <select name="accountId" defaultValue={c.accountId ?? ""}>
                        <option value="" disabled>
                          Choose…
                        </option>
                        {c.availableAccounts!.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name} ({a.id})
                          </option>
                        ))}
                      </select>
                    </label>
                    <button className="tt-button" type="submit">
                      Use this account
                    </button>
                  </form>
                )}
              </div>
            );
          })}
          <AnalyticsStatusCard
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
          />
        </div>
      </section>

      <section className="tt-card">
        <h3 className="tt-h3">Campaign matching</h3>
        <p className="tt-sub">
          Status comes from each platform at the last sync (Active, Paused, or Ended for completed, archived or removed campaigns). Enquiries are matched to campaigns by <code>utm_campaign</code> and to creatives by <code>utm_content</code>. A campaign matches
          automatically: the tags its ads use (read from their landing URLs at every sync), its platform ID, or its name, case-insensitive. Set a tag
          below only to override. Creatives match the same way with <code>utm_content</code>. Tip: ID tags such as{" "}
          <code>utm_campaign={"{{campaign.id}}"}</code> in Meta or LinkedIn URL tracking always match with no setup.
        </p>
        {campaigns.length === 0 ? (
          <p className="tt-empty">No campaigns synced yet.</p>
        ) : (
          <div className="tt-table-wrap">
            <table className="tt-table">
              <thead>
                <tr>
                  <th>Platform</th>
                  <th>Status</th>
                  <th>Campaign</th>
                  <th>ID</th>
                  <th>Detected from ads</th>
                  <th>Override tag</th>
                </tr>
              </thead>
              <tbody>
                {[...campaigns]
                  .sort((x, y) => STATE_ORDER[campaignState(x.status)] - STATE_ORDER[campaignState(y.status)])
                  .map((c) => (
                  <tr key={`${c.platform}:${c.id}`}>
                    <td>{LABELS.platform[c.platform]}</td>
                    <td>
                      <CampaignStatusBadge status={c.status} />
                    </td>
                    <td>
                      {c.name}
                      {c.isSample && <span className="tt-tag"> Sample data</span>}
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
                          <input name="utmCampaign" defaultValue={c.utmCampaign ?? ""} placeholder="(automatic)" />
                          <button className="tt-button tt-button-ghost" type="submit">
                            Save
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
      </section>

      <section className="tt-card">
        <h3 className="tt-h3">Sites that can post enquiries</h3>
        <p className="tt-sub">
          The site key is public (it ships in the site&apos;s JavaScript). Browsers may only post from the listed origins. Add a site with{" "}
          <code>pnpm site:create</code>.
        </p>
        <div className="tt-table-wrap">
          <table className="tt-table">
            <thead>
              <tr>
                <th>Site</th>
                <th>Site key</th>
                <th>Allowed origins</th>
                <th>Status</th>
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
                  <td>{s.active ? "Active" : "Inactive"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="tt-card">
        <h3 className="tt-h3">Recent sync jobs</h3>
        {jobs.length === 0 ? (
          <p className="tt-empty">No jobs yet. The daily sync runs at 03:00 UTC.</p>
        ) : (
          <div className="tt-table-wrap">
            <table className="tt-table">
              <thead>
                <tr>
                  <th>Started</th>
                  <th>Kind</th>
                  <th>Platform</th>
                  <th>Trigger</th>
                  <th>Status</th>
                  <th>Detail</th>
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
                    <td>{j.status}</td>
                    <td className="tt-sub">{j.error ?? (j.result ? JSON.stringify(j.result) : "")}</td>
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
