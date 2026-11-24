import { LABELS, type Platform } from "@tuego/core";
import { SourceCard, formatInt, formatPct, pctChange } from "@tuego/ui";
import { env } from "@/lib/env";
import type { loadDashboard } from "@/server/reporting";

type Dashboard = Awaited<ReturnType<typeof loadDashboard>>;

const ratio = (a: number, b: number) => (b ? a / b : null);
const shortDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const last14 = <T,>(arr: T[]) => arr.slice(-14);

/** One ad platform's figures for the period, with change against the period before and its last 14 days of spend. */
export function PlatformCard({
  platform,
  data,
  before,
  series,
  dates,
  money,
}: {
  platform: Platform;
  data: Dashboard;
  before: Dashboard;
  series: number[];
  dates: string[];
  money: (v: number) => string;
}) {
  const m = data.report.platforms[platform];
  const b = before.report.platforms[platform];
  const enabled = env.platformEnabled(platform);
  return (
    <SourceCard
      title={LABELS.platform[platform]}
      badge={!enabled ? <span className="tt-badge">Off</span> : undefined}
      empty={m ? undefined : enabled ? "No data synced for this period. Connect it in Settings." : "Switched off for this release."}
      headline={{ label: "Spend", value: m ? money(m.spend) : "—", change: pctChange(m?.spend ?? null, b?.spend ?? null), lowerIsBetter: true }}
      ring={m ? { value: ratio(m.qualifiedContacts, m.uniqueContacts), label: "qualified", caption: `${m.qualifiedContacts} of ${m.uniqueContacts} contacts` } : undefined}
      stats={
        m
          ? [
              { label: "Impressions", value: formatInt(m.impressions), change: pctChange(m.impressions, b?.impressions ?? null) },
              { label: "Clicks", value: formatInt(m.clicks), change: pctChange(m.clicks, b?.clicks ?? null) },
              { label: "CTR", value: formatPct(ratio(m.clicks, m.impressions)) },
              { label: "Video views", value: formatInt(m.videoViews) },
              { label: "Platform conversions", value: formatInt(Math.round(m.platformConversions)) },
              {
                label: "Cost / qualified",
                value: m.costPerQualified == null ? "—" : money(m.costPerQualified),
                change: pctChange(m.costPerQualified, b?.costPerQualified ?? null),
                lowerIsBetter: true,
              },
            ]
          : []
      }
      bars={m ? { title: "Daily spend, last 14 days", values: last14(series), labels: last14(dates).map(shortDate), format: money } : undefined}
    />
  );
}
