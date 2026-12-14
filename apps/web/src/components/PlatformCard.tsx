import { LABELS, type Platform } from "@tuego/core";
import { SourceCard, formatInt, formatPct, pctChange, type Locale, type Translate } from "@tuego/ui";
import { env } from "@/lib/env";
import type { Figure, loadDashboard } from "@/server/reporting";

type Dashboard = Awaited<ReturnType<typeof loadDashboard>>;

const ratio = (a: number, b: number) => (b ? a / b : null);
const last14 = <T,>(arr: T[]) => arr.slice(-14);

/** One ad platform's figures for the period, with change against the period before and its last 14 days of spend. */
export function PlatformCard({
  platform,
  data,
  now = data,
  before,
  series,
  dates,
  money,
  delta = pctChange,
  note,
  locale,
  t,
}: {
  platform: Platform;
  data: Dashboard;
  /** The figures the changes start from: `data`, or the latest days for a brand that has just started. */
  now?: Dashboard;
  before: Dashboard;
  series: number[];
  dates: string[];
  money: (v: number) => string;
  /** The change between the compared windows, and what it compares (for its tooltip): from changeWords. */
  delta?: (current: number | null, previous: number | null) => number | null;
  note?: (format: (v: number) => string, current: number | null, previous: number | null, figure?: Figure, platform?: Platform) => string;
  locale: Locale;
  t: Translate;
}) {
  const shortDate = (d: string) =>
    new Date(`${d}T00:00:00Z`).toLocaleDateString(locale === "it" ? "it-IT" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const m = data.report.platforms[platform];
  const n = now.report.platforms[platform];
  const b = before.report.platforms[platform];
  const enabled = env.platformEnabled(platform);
  return (
    <SourceCard
      title={t(LABELS.platform[platform])}
      badge={!enabled ? <span className="tt-badge">{t("Off")}</span> : undefined}
      empty={m ? undefined : enabled ? t("No data synced for this period. Connect it in Settings.") : t("Switched off for this release.")}
      headline={{ label: t("Spend"), value: m ? money(m.spend) : "—", change: delta(n?.spend ?? null, b?.spend ?? null), changeNote: note?.(money, n?.spend ?? null, b?.spend ?? null, "spend", platform), lowerIsBetter: true }}
      ring={
        m
          ? {
              value: ratio(m.qualifiedContacts, m.uniqueContacts),
              label: t("qualified"),
              caption: t("{qualified} of {total} contacts", { qualified: m.qualifiedContacts, total: m.uniqueContacts }),
            }
          : undefined
      }
      stats={
        m
          ? [
              { label: t("Impressions"), value: formatInt(m.impressions), change: delta(n?.impressions ?? null, b?.impressions ?? null), changeNote: note?.(formatInt, n?.impressions ?? null, b?.impressions ?? null, "impressions", platform) },
              { label: t("Clicks"), value: formatInt(m.clicks), change: delta(n?.clicks ?? null, b?.clicks ?? null), changeNote: note?.(formatInt, n?.clicks ?? null, b?.clicks ?? null, "clicks", platform) },
              { label: "CTR", value: formatPct(ratio(m.clicks, m.impressions) ?? 0) },
              { label: t("Video views"), value: formatInt(m.videoViews) },
              { label: t("Platform conversions"), value: formatInt(Math.round(m.platformConversions)) },
              {
                label: t("Cost / qualified"),
                value: m.costPerQualified == null ? "—" : money(m.costPerQualified),
                change: delta(n?.costPerQualified ?? null, b?.costPerQualified ?? null),
                changeNote: note?.(money, n?.costPerQualified ?? null, b?.costPerQualified ?? null, "costPerQualified", platform),
                lowerIsBetter: true,
              },
            ]
          : []
      }
      bars={m ? { title: t("Daily spend, last 14 days"), values: last14(series), labels: last14(dates).map(shortDate), format: money } : undefined}
      t={t}
    />
  );
}
