import { describe, expect, it } from "vitest";
import { englishT } from "@tuego/ui";
import { changeWords } from "@/lib/change-notes";
import { changeWindows, type changeBasis, type DailySeries } from "@/server/reporting";

// NFC: nothing before its launch on the evening of 11 Dec; it is now 14 Dec in Dubai, still running.
const TODAY = "2026-12-14";
const series = (from: string, spend: Record<string, number>): DailySeries => {
  const dates: string[] = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${TODAY}T00:00:00Z`); t += 86_400_000) dates.push(new Date(t).toISOString().slice(0, 10));
  const zeros = dates.map(() => 0);
  return { dates, spend: dates.map((d) => spend[d] ?? 0), clicks: zeros, impressions: zeros, sessions: zeros, engagedSessions: zeros, enquiries: zeros, spendByPlatform: {} };
};
const nfc = series("2026-11-15", { "2026-12-11": 47, "2026-12-12": 524, "2026-12-13": 781, "2026-12-14": 57 });
const upTo = (to: string) => ({ ...nfc, dates: nfc.dates.filter((d) => d <= to) });

describe("change windows: complete days, equal length, the same for every brand", () => {
  it("end 12 Dec: 12 Dec against the launch day 11 Dec", () => {
    expect(changeWindows({ from: "2026-11-15", to: "2026-12-12" }, upTo("2026-12-12"), true, TODAY)).toEqual({
      current: { from: "2026-12-12", to: "2026-12-12" }, previous: { from: "2026-12-11", to: "2026-12-11" }, launch: "2026-12-11", todayLeftOut: false,
    });
  });

  it("end 13 Dec: 13 Dec against 12 Dec; with an odd count of complete days the launch day sits out", () => {
    expect(changeWindows({ from: "2026-11-15", to: "2026-12-13" }, upTo("2026-12-13"), true, TODAY)).toEqual({
      current: { from: "2026-12-13", to: "2026-12-13" }, previous: { from: "2026-12-12", to: "2026-12-12" }, launch: "2026-12-11", todayLeftOut: false,
    });
  });

  it("end 14 Dec (today, still running): today is left out, so the same complete days as ending on 13 Dec", () => {
    expect(changeWindows({ from: "2026-11-15", to: "2026-12-14" }, nfc, true, TODAY)).toEqual({
      current: { from: "2026-12-13", to: "2026-12-13" }, previous: { from: "2026-12-12", to: "2026-12-12" }, launch: "2026-12-11", todayLeftOut: true,
    });
  });

  it("a brand with an earlier period: the period's complete days against as many days before them", () => {
    expect(changeWindows({ from: "2026-11-15", to: "2026-12-14" }, nfc, false, TODAY)).toEqual({
      current: { from: "2026-11-15", to: "2026-12-13" }, previous: { from: "2026-10-17", to: "2026-11-14" }, launch: null, todayLeftOut: true,
    });
  });

  it("says why there is nothing to compare", () => {
    expect(changeWindows({ from: "2026-11-15", to: "2026-12-11" }, upTo("2026-12-11"), true, TODAY)).toEqual({ reason: "too_few_days", launch: "2026-12-11" });
    expect(changeWindows({ from: TODAY, to: TODAY }, nfc, false, TODAY)).toEqual({ reason: "today_only", launch: null });
  });
});

describe("change words", () => {
  const basis = (w: ReturnType<typeof changeWindows>) =>
    ("reason" in w ? { windows: null, why: w, now: null, then: null } : { windows: w, why: null, now: {}, then: {} }) as unknown as Awaited<ReturnType<typeof changeBasis>>;
  const fmt = (v: number) => v.toLocaleString("en-GB");

  it("names both windows and both values in the badge's tooltip, and what the totals cover", () => {
    const range = { from: "2026-11-15", to: "2026-12-14" };
    const w = changeWords(basis(changeWindows(range, nfc, true, TODAY)), range, englishT, "en");
    expect(w.delta(5571, 8334)).toBeCloseTo(-0.3315, 3);
    expect(w.note(fmt, 5571, 8334)).toBe("13 Dec: 5,571 · 12 Dec: 8,334");
    expect(w.note(fmt, 3, 0)).toBe("13 Dec: 3 · 12 Dec: 0 · nothing in 12 Dec to compare with");
    expect(w.line).toBe("Totals: 15 Nov – 14 Dec · changes: 13 Dec vs 12 Dec, complete days since launch on 11 Dec · today is left out of changes until it ends · hover a change for both values · Dubai enquiry dates");
  });

  it("explains a missing change instead of an unexplained dash", () => {
    const range = { from: "2026-11-15", to: "2026-12-11" };
    const w = changeWords(basis(changeWindows(range, upTo("2026-12-11"), true, TODAY)), range, englishT, "en");
    expect(w.delta(47, 0)).toBeNull();
    expect(w.note(fmt, 47, 0)).toBe("Launched 11 Dec: a change needs at least two complete days since launch.");
  });
});
