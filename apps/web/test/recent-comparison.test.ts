import { describe, expect, it } from "vitest";
import { recentComparison, type DailySeries } from "@/server/reporting";

const series = (spend: number[], sessions: number[] = spend.map(() => 0)): DailySeries => {
  const dates = spend.map((_, i) => `2026-12-${String(i + 1).padStart(2, "0")}`);
  const zeros = dates.map(() => 0);
  return { dates, spend, clicks: zeros, impressions: zeros, sessions, engagedSessions: zeros, enquiries: zeros, spendByPlatform: {} };
};

describe("recent comparison, for a brand that has just started", () => {
  it("compares its latest day with the day before when it has two days of ads", () => {
    expect(recentComparison(series([0, 0, 0, 5, 7]))).toEqual({
      current: { from: "2026-12-05", to: "2026-12-05" },
      previous: { from: "2026-12-04", to: "2026-12-04" },
    });
  });
  it("splits a longer start in two equal halves, newest last", () => {
    expect(recentComparison(series([0, 1, 1, 1, 1, 1]))).toEqual({
      current: { from: "2026-12-05", to: "2026-12-06" },
      previous: { from: "2026-12-03", to: "2026-12-04" },
    });
  });
  it("counts from the first day of ads even when site visits started earlier", () => {
    expect(recentComparison(series([0, 0, 0, 3, 3], [2, 2, 2, 2, 2]))?.previous).toEqual({ from: "2026-12-04", to: "2026-12-04" });
  });
  it("has nothing to compare with one day of data, or none", () => {
    expect(recentComparison(series([0, 0, 0, 0, 9]))).toBeNull();
    expect(recentComparison(series([0, 0, 0]))).toBeNull();
  });
});
