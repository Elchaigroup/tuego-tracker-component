import type { CampaignPerformance } from "@tuego/core";
import type { GoalRow, GoalState, Translate } from "@tuego/ui";

/**
 * Each campaign that has spent is on track (cost per qualified within the benchmark), at risk (at 80% of it or more,
 * or half the benchmark spent with nothing qualified yet) or off track (above it). Campaigns with no spend are left out.
 */
export function goalsFor(campaigns: CampaignPerformance[], benchmark: number, money: (v: number) => string, t: Translate) {
  const counts: Record<GoalState, number> = { ok: 0, risk: 0, off: 0 };
  const rows: GoalRow[] = campaigns
    .filter((c) => c.spend > 0)
    .map((c) => {
      let state: GoalState;
      let progress: number;
      if (c.overBenchmark) {
        state = "off";
        progress = 1;
      } else if (c.costPerQualified == null) {
        state = c.spend >= benchmark / 2 ? "risk" : "ok";
        progress = c.spend / benchmark;
      } else {
        state = c.costPerQualified >= benchmark * 0.8 ? "risk" : "ok";
        progress = c.costPerQualified / benchmark;
      }
      counts[state] += 1;
      return {
        label: c.campaignName,
        state,
        progress,
        current:
          c.costPerQualified == null
            ? t("Spent {amount}, none qualified yet", { amount: money(c.spend) })
            : t("{amount} per qualified", { amount: money(c.costPerQualified) }),
        target: t("Target {target}", { target: money(benchmark) }),
      };
    });
  return { counts, rows };
}
