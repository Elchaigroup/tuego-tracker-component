import { describe, expect, it } from "vitest";
import { recentComparison, withDayAt, type DailySeries, type DashboardData } from "@/server/reporting";
import { daySoFar } from "@/server/sync-service";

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
  it("skips a launch day that ran only part of the day, so it never reads as +1,000%", () => {
    // NFC: 11 Dec AED 47 (launched in the evening), 12 Dec AED 524, 13 Dec AED 658.
    const nfc = series([0, 47, 524, 658]);
    expect(recentComparison(nfc)).toEqual({ current: { from: "2026-12-04", to: "2026-12-04" }, previous: { from: "2026-12-03", to: "2026-12-03" } });
    // Up to 12 Dec there is only one full day: nothing to compare yet, rather than a false jump.
    expect(recentComparison(series([0, 47, 524]))).toBeNull();
  });
});

describe("today against the same time on the earlier day", () => {
  it("replaces the earlier day's full figures with its figures at the same time", () => {
    const m = (spend: number, impressions: number) => ({ spend, impressions, clicks: 10, videoViews: 0, platformConversions: 0 });
    const dash = (meta: ReturnType<typeof m>) => ({ report: { totals: { ...meta }, platforms: { meta: { ...meta } } } }) as unknown as DashboardData;
    const then = dash(m(524, 127_000));
    const out = withDayAt(then, dash(m(524, 127_000)), { meta: m(400, 90_000) });
    expect(out.report.totals.spend).toBe(400);
    expect(out.report.platforms.meta!.impressions).toBe(90_000);
    expect(then.report.totals.spend).toBe(524);
  });

  it("records a day's running totals in AED with each sync", () => {
    const row = (date: string, spend: number, currency = "AED") => ({ date, spend, currency, impressions: 100, clicks: 5, videoViews: 50, conversions: 1 });
    expect(daySoFar([row("2026-12-13", 100), row("2026-12-13", 10, "USD"), row("2026-12-12", 999)], "2026-12-13")).toEqual({
      day: "2026-12-13", spend: 136.73, impressions: 200, clicks: 10, videoViews: 100, platformConversions: 2,
    });
  });
});
