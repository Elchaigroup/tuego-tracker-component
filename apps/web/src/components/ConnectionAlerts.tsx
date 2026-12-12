import { LABELS } from "@tuego/core";
import type { Translate } from "@tuego/ui";
import { setBrandAction } from "@/app/brand-actions";
import type { BrandId } from "@/lib/brands";
import type { ConnectionAlert } from "@/server/connection-alerts";

const MESSAGE: Record<ConnectionAlert["kind"], string> = {
  reconnect: "{platform} has stopped syncing for {brand}: its login expired or was revoked. Ads, spend and statuses are not updating.",
  choose_account: "{platform} is connected for {brand}, but no ad account is chosen, so nothing syncs.",
  expiring: "The {platform} login for {brand} ends on {date}. Reconnect before then so syncing doesn't stop.",
  failing: "{platform} sync for {brand} is failing. The tracker keeps retrying; if this stays, reconnect it.",
  stale: "{platform} data for {brand} hasn't updated since {time}. The automatic sync has stopped; check Settings.",
};

/**
 * A bar at the top of every page while an ad platform needs attention, in any brand: what's wrong and the button that
 * fixes it. Reconnecting starts the platform's sign-in for the brand shown; for another brand it first switches to it.
 * In HR the logins come from marketing, so it says where to reconnect instead.
 */
export function ConnectionAlerts({ alerts, current, isAdmin, hr, t, locale, updatedAt }: { alerts: ConnectionAlert[]; current: BrandId; isAdmin: boolean; hr?: boolean; t: Translate; locale: string; updatedAt?: string | null }) {
  const fresh = updatedAt ? <p className="conn-fresh">{t("Ad data updated {ago}, automatically every 5 minutes; statuses every minute.", { ago: ago(updatedAt, t) })}</p> : null;
  if (!alerts.length) return fresh;
  return (
    <>
    <div className="conn-alerts" role="alert">
      {alerts.map((a) => {
        const platform = t(LABELS.platform[a.platform]);
        const date = a.expiresAt ? new Date(a.expiresAt).toLocaleDateString(locale === "it" ? "it-IT" : "en-GB", { day: "numeric", month: "long", timeZone: "Asia/Dubai" }) : "";
        const time = a.lastSync ? ago(a.lastSync, t) : t("it was connected");
        const urgent = a.kind === "reconnect" || a.kind === "choose_account" || a.kind === "stale";
        const toSettings = a.kind === "choose_account" || a.kind === "stale";
        const action = a.kind === "choose_account" ? t("Choose the ad account") : a.kind === "stale" ? t("Open Settings") : t("Reconnect {platform}", { platform });
        return (
          <div key={`${a.brandId}:${a.platform}`} className={`conn-alert${urgent ? " conn-alert-urgent" : ""}`} title={a.detail}>
            <span className="conn-alert-dot" aria-hidden />
            <p>{t(MESSAGE[a.kind], { platform, brand: a.brandName, date, time })}</p>
            {hr ? (
              <span className="conn-alert-note">{t("Reconnect it in the marketing tracker's Settings (TUEGO); HR picks it up automatically.")}</span>
            ) : !isAdmin ? (
              <span className="conn-alert-note">{t("Ask an admin to reconnect it in Settings.")}</span>
            ) : a.brandId === current ? (
              <a className="conn-alert-btn" href={toSettings ? "/settings#sources" : `/api/connect/${a.platform}`}>
                {action}
              </a>
            ) : (
              <form action={setBrandAction}>
                <input type="hidden" name="path" value="/settings" />
                <button className="conn-alert-btn" type="submit" name="brand" value={a.brandId}>
                  {t("Open {brand} Settings", { brand: a.brandName })}
                </button>
              </form>
            )}
          </div>
        );
      })}
    </div>
    {fresh}
    </>
  );
}

/** "just now", "4 minutes ago", "2 hours ago", "3 days ago". */
function ago(iso: string, t: Translate): string {
  const min = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (min < 1) return t("just now");
  if (min < 60) return t(min === 1 ? "1 minute ago" : "{n} minutes ago", { n: min });
  const h = Math.round(min / 60);
  if (h < 48) return t(h === 1 ? "1 hour ago" : "{n} hours ago", { n: h });
  return t("{n} days ago", { n: Math.round(h / 24) });
}
