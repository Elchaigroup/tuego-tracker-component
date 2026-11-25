import type { JobStatus } from "@tuego/core";
import { cx, formatDateTime, formatInt, formatPct } from "./format";
import { englishT, type Translate } from "./i18n";

export interface SiteTrafficRow {
  utmCampaign: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  sessions: number;
  engagedSessions: number;
  totalUsers: number;
  keyEvents: number;
}

/** Website sessions from GA4 by campaign, source and medium. */
export function SiteTrafficTable({ rows, limit = 15, t = englishT }: { rows: SiteTrafficRow[]; limit?: number; t?: Translate }) {
  if (rows.length === 0) return <p className="tt-empty">{t("No GA4 traffic for this period yet. Connect GA4 in Settings and run a sync.")}</p>;
  const shown = rows.slice(0, limit);
  return (
    <div className="tt-table-wrap">
      <table className="tt-table tt-num-table">
        <thead>
          <tr>
            <th>{t("Campaign · source / medium")}</th>
            <th>{t("Sessions")}</th>
            <th>{t("Engaged")}</th>
            <th>{t("Engagement rate")}</th>
            <th>{t("Users")}</th>
            <th>{t("Key events")}</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((r, i) => (
            <tr key={i}>
              <td>
                {r.utmCampaign ?? <span className="tt-sub">{t("(no campaign)")}</span>}
                <div className="tt-sub">
                  {r.utmSource ?? t("(direct)")} / {r.utmMedium ?? t("(none)")}
                </div>
              </td>
              <td>{formatInt(r.sessions)}</td>
              <td>{formatInt(r.engagedSessions)}</td>
              <td>{formatPct(r.sessions ? r.engagedSessions / r.sessions : null)}</td>
              <td>{formatInt(r.totalUsers)}</td>
              <td>{formatInt(Math.round(r.keyEvents * 100) / 100)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > limit && <p className="tt-sub">{t("Showing the top {limit} of {total} rows by sessions.", { limit, total: rows.length })}</p>}
    </div>
  );
}

export interface AnalyticsStatusCardProps {
  state: "connected" | "not_configured" | "disabled" | "error";
  propertyId: string;
  /** The service account to grant Viewer access to on the GA4 property. */
  serviceAccountEmail: string | null;
  keyError?: string | null;
  lastSync?: { status: JobStatus; finishedAt: string | null; error?: string | null; rows?: number | null } | null;
  syncAction?: (formData: FormData) => void | Promise<void>;
  t?: Translate;
}

const LABEL: Record<AnalyticsStatusCardProps["state"], string> = {
  connected: "Configured",
  not_configured: "Credentials missing",
  disabled: "Switched off",
  error: "Needs attention",
};

export function AnalyticsStatusCard(p: AnalyticsStatusCardProps) {
  const t = p.t ?? englishT;
  const stateClass = p.state === "connected" ? "tt-state-connected" : p.state === "error" ? "tt-state-error" : "tt-state-not_connected";
  return (
    <section className="tt-card tt-connector">
      <header className="tt-card-head">
        <h3 className="tt-h3">Google Analytics 4</h3>
        <span className={cx("tt-badge", stateClass)}>{t(LABEL[p.state])}</span>
      </header>
      <dl className="tt-dl">
        <dt>{t("Property")}</dt>
        <dd>{p.propertyId || "—"}</dd>
        <dt>{t("Service account")}</dt>
        <dd>{p.serviceAccountEmail ? <code>{p.serviceAccountEmail}</code> : "—"}</dd>
        <dt>{t("Last sync")}</dt>
        <dd>
          {p.lastSync ? (
            <>
              <span className={cx(p.lastSync.status === "failed" && "tt-text-over")}>{t(p.lastSync.status)}</span> {formatDateTime(p.lastSync.finishedAt)}
              {p.lastSync.rows != null && <span className="tt-sub"> · {t("{n} rows", { n: p.lastSync.rows })}</span>}
              {p.lastSync.error && <div className="tt-sub tt-text-over">{p.lastSync.error}</div>}
            </>
          ) : (
            t("Never")
          )}
        </dd>
      </dl>
      {p.keyError && <p className="tt-sub tt-text-over">{p.keyError}</p>}
      <p className="tt-sub">
        {t(
          "Read-only (analytics.readonly). Grant access in GA4: Admin → Property access management → add the service account email above as a Viewer.",
        )}
      </p>
      {p.syncAction && p.state !== "disabled" && p.state !== "not_configured" && (
        <div className="tt-actions">
          <form action={p.syncAction}>
            <button className="tt-button tt-button-ghost" type="submit">
              {t("Sync now")}
            </button>
          </form>
        </div>
      )}
    </section>
  );
}
