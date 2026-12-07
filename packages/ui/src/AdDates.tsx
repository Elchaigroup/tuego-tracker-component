import type { AdDates } from "@tuego/core";
import { englishT, type Translate } from "./i18n";

const dayFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Dubai" });
const plainDayFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** "20 Nov 2026": a timestamp shown on its Dubai day, or a platform YYYY-MM-DD day as given. */
export function formatDay(v: string | null | undefined): string | null {
  if (!v) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return plainDayFmt.format(new Date(`${v}T00:00:00Z`));
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : dayFmt.format(d);
}

/**
 * One line of dates under a campaign or an ad, to check at a glance when it went live and when it last ran:
 * published or started on the platform, first and last day with delivery, and when the tracker first saw it.
 */
export function AdDatesLine({ dates, kind, id, t = englishT }: { dates?: AdDates | null; kind: "ad" | "campaign"; id?: string | null; t?: Translate }) {
  const started = formatDay(dates?.startedAt);
  const first = formatDay(dates?.firstDelivery);
  const last = formatDay(dates?.lastDelivery);
  const seen = formatDay(dates?.firstSeenAt);
  const parts: string[] = [];
  if (started) parts.push(t(kind === "ad" ? "Published {date}" : "Started {date}", { date: started }));
  if (first && last) parts.push(first === last ? t("Ran on {date}", { date: first }) : t("Ran {first} – {last}", { first, last }));
  else parts.push(t("No delivery yet"));
  if (seen && !started) parts.push(t("In tracker since {date}", { date: seen }));
  if (id) parts.push(t("ID {id}", { id }));
  return <div className="tt-sub tt-ad-dates">{parts.join(" · ")}</div>;
}
