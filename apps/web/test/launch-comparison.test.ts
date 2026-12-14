import { describe, expect, it } from "vitest";
import { scaled, sinceLaunch, type DailySeries, type DashboardData } from "@/server/reporting";

const series = (spend: number[]): DailySeries => {
  const dates = spend.map((_, i) => `2026-12-${String(i + 8).padStart(2, "0")}`);
  const zeros = dates.map(() => 0);
  return { dates, spend, clicks: zeros, impressions: zeros, sessions: zeros, engagedSessions: zeros, enquiries: zeros, spendByPlatform: {} };
};

describe("changes for a brand that launched inside the chosen period", () => {
  it("compares its later days since launch with its earlier days, launch day included", () => {
    // NFC: nothing 8–10 Dec, launched 11 Dec, then 12, 13, 14 Dec.
    expect(sinceLaunch(series([0, 0, 0, 47, 524, 658, 700]))).toEqual({
      launch: "2026-12-11",
      earlier: { from: "2026-12-11", to: "2026-12-12" },
      later: { from: "2026-12-13", to: "2026-12-14" },
    });
  });

  it("gives the earlier part the extra day when the days don't split evenly", () => {
    expect(sinceLaunch(series([0, 47, 524, 658]))).toEqual({
      launch: "2026-12-09",
      earlier: { from: "2026-12-09", to: "2026-12-10" },
      later: { from: "2026-12-11", to: "2026-12-11" },
    });
  });

  it("has nothing to compare with a single day since launch, or none", () => {
    expect(sinceLaunch(series([0, 0, 47]))).toBeNull();
    expect(sinceLaunch(series([0, 0, 0]))).toBeNull();
  });

  it("compares per day when the parts differ in length: counts scale, ratios don't", () => {
    const d = {
      report: { totals: { spend: 100, impressions: 1000, costPerQualified: 50 }, unattributed: { enquiries: 4 }, platforms: { meta: { spend: 100, clicks: 10 } } },
      allEnquiries: 4,
      traffic: [{ sessions: 20, engagedSessions: 10 }],
    } as unknown as DashboardData;
    const half = scaled(d, 0.5);
    expect(half.report.totals).toMatchObject({ spend: 50, impressions: 500, costPerQualified: 50 });
    expect(half.report.platforms.meta).toMatchObject({ spend: 50, clicks: 5 });
    expect(half.allEnquiries).toBe(2);
    expect(half.traffic[0]!.sessions).toBe(10);
    expect(d.report.totals.spend).toBe(100);
  });
});
