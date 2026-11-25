import { LABELS, type JobStatus, type Platform } from "@tuego/core";
import { cx, formatDateTime } from "./format";
import { englishT, type Translate } from "./i18n";

export type ConnectorState = "connected" | "not_connected" | "disabled" | "not_configured" | "error";

export interface ConnectorStatusCardProps {
  platform: Platform;
  state: ConnectorState;
  accountName?: string | null;
  accountId?: string | null;
  connectedBy?: string | null;
  tokenExpiresAt?: string | null;
  lastSync?: { status: JobStatus; finishedAt: string | null; error?: string | null; insightRows?: number | null } | null;
  /** Where the Connect button goes (starts the OAuth flow). */
  connectHref?: string;
  /** Form action for "Sync now". */
  syncAction?: (formData: FormData) => void | Promise<void>;
  /** Form action for "Disconnect". */
  disconnectAction?: (formData: FormData) => void | Promise<void>;
  note?: string;
  t?: Translate;
}

const STATE_LABEL: Record<ConnectorState, string> = {
  connected: "Connected",
  not_connected: "Not connected",
  disabled: "Switched off",
  not_configured: "Credentials missing",
  error: "Needs attention",
};

export function ConnectorStatusCard(p: ConnectorStatusCardProps) {
  const t = p.t ?? englishT;
  return (
    <section className="tt-card tt-connector">
      <header className="tt-card-head">
        <h3 className="tt-h3">{t(LABELS.platform[p.platform])}</h3>
        <span className={cx("tt-badge", `tt-state-${p.state}`)}>{t(STATE_LABEL[p.state])}</span>
      </header>
      <dl className="tt-dl">
        {p.accountName || p.accountId ? (
          <>
            <dt>{t("Ad account")}</dt>
            <dd>
              {p.accountName ?? p.accountId}
              {p.accountName && p.accountId ? <span className="tt-sub"> ({p.accountId})</span> : null}
            </dd>
          </>
        ) : null}
        {p.connectedBy && (
          <>
            <dt>{t("Connected by")}</dt>
            <dd>{p.connectedBy}</dd>
          </>
        )}
        {p.tokenExpiresAt && (
          <>
            <dt>{t("Token expires")}</dt>
            <dd>{formatDateTime(p.tokenExpiresAt)}</dd>
          </>
        )}
        <dt>{t("Last sync")}</dt>
        <dd>
          {p.lastSync ? (
            <>
              <span className={cx(p.lastSync.status === "failed" && "tt-text-over")}>{t(p.lastSync.status)}</span>{" "}
              {formatDateTime(p.lastSync.finishedAt)}
              {p.lastSync.insightRows != null && <span className="tt-sub"> · {t("{n} rows", { n: p.lastSync.insightRows })}</span>}
              {/* Known sync messages are translated; platform API errors stay as the platform wrote them. */}
              {p.lastSync.error && <div className="tt-sub tt-text-over">{t(p.lastSync.error)}</div>}
            </>
          ) : (
            t("Never")
          )}
        </dd>
      </dl>
      {p.note && <p className="tt-sub">{p.note}</p>}
      <div className="tt-actions">
        {p.connectHref && p.state !== "disabled" && p.state !== "not_configured" && (
          <a className="tt-button" href={p.connectHref}>
            {p.state === "connected" ? t("Reconnect") : t("Connect")}
          </a>
        )}
        {p.syncAction && p.state === "connected" && (
          <form action={p.syncAction}>
            <input type="hidden" name="platform" value={p.platform} />
            <button className="tt-button tt-button-ghost" type="submit">
              {t("Sync now")}
            </button>
          </form>
        )}
        {p.disconnectAction && (p.state === "connected" || p.state === "error") && (
          <form action={p.disconnectAction}>
            <input type="hidden" name="platform" value={p.platform} />
            <button className="tt-button tt-button-ghost" type="submit">
              {t("Disconnect")}
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
