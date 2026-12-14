import { LABELS } from "@tuego/core";
import type { Translate } from "@tuego/ui";
import { setBrandAction } from "@/app/brand-actions";
import type { BrandId } from "@/lib/brands";
import type { ConnectionAlert } from "@/server/connection-alerts";

const MESSAGE: Record<ConnectionAlert["kind"], string> = {
  limited: "{platform} has paused the tracker's requests until {time} ({brand}): its daily request limit is used up. Nothing to reconnect; figures already synced stay, and new ones resume on their own.",
  outage: "{platform} is having a problem on its side for {brand}, so its figures aren't updating. Nothing to reconnect: the tracker retries every 5 minutes and catches up once it recovers.",
  partial: "{platform} is partly down on its side for {brand}: spend, impressions and clicks are up to date; video views, outbound clicks, landing page views and conversions show their last known figures until it recovers.",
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
  // A request limit or a platform's own trouble belongs to the whole tracker, not one brand: one bar names every brand it affects.
  const shown: ConnectionAlert[] = [];
  for (const a of alerts) {
    const shared = a.kind === "limited" || a.kind === "outage" || a.kind === "partial";
    const same = shared ? shown.find((x) => x.kind === a.kind && x.platform === a.platform) : undefined;
    if (same) same.brandName = `${same.brandName}, ${a.brandName}`;
    else shown.push({ ...a });
  }
  if (!shown.length) return fresh;
  return (
    <>
    <div className="conn-alerts" role="alert">
      {shown.map((a) => {
        const platform = t(LABELS.platform[a.platform]);
        const date = a.expiresAt ? new Date(a.expiresAt).toLocaleDateString(locale === "it" ? "it-IT" : "en-GB", { day: "numeric", month: "long", timeZone: "Asia/Dubai" }) : "";
        const time =
          a.kind === "limited" && a.expiresAt
            ? new Date(a.expiresAt).toLocaleString(locale === "it" ? "it-IT" : "en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dubai" }) + " " + t("Dubai time")
            : a.lastSync ? ago(a.lastSync, t) : t("it was connected");
        const urgent = a.kind === "reconnect" || a.kind === "choose_account" || a.kind === "stale";
        const toSettings = a.kind === "choose_account" || a.kind === "stale";
        const action = a.kind === "choose_account" ? t("Choose the ad account") : a.kind === "stale" ? t("Open Settings") : t("Reconnect {platform}", { platform });
        return (
          <div key={`${a.brandId}:${a.platform}`} className={`conn-alert${urgent ? " conn-alert-urgent" : ""}`} title={a.detail}>
            <span className="conn-alert-dot" aria-hidden />
            <p>{t(MESSAGE[a.kind], { platform, brand: a.brandName, date, time })}</p>
            {a.kind === "outage" || a.kind === "partial" ? null : a.kind === "limited" ? (
              a.platform === "google_ads" && isAdmin && !hr ? (
                <a className="conn-alert-btn" href="https://ads.google.com/aw/apicenter" target="_blank" rel="noopener noreferrer" title={t("Apply for Basic access there to raise the limit to 15,000 a day.")}>
                  {t("Raise the limit")}
                </a>
              ) : null
            ) : hr ? (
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
