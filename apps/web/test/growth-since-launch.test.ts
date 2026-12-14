import { describe, expect, it } from "vitest";
import { englishT } from "@tuego/ui";
import { changeWords } from "@/lib/change-notes";
import { growthWindows, type changeBasis } from "@/server/reporting";

const basis = (w: ReturnType<typeof growthWindows>) =>
  ("reason" in w ? { windows: null, why: w, now: null, then: null, startOf: () => null } : { windows: w, why: null, now: {}, then: {}, startOf: (f: string) => (f === "enquiries" ? "2026-12-12" : w.launch) }) as unknown as Awaited<ReturnType<typeof changeBasis>>;
const fmt = (v: number) => v.toLocaleString("en-GB");

describe("growth since launch, the same for every brand", () => {
  it("measures the total from the launch day to the end of the chosen period against the launch day", () => {
    // NFC launched 11 Dec; TUEGO 15 Oct; whatever the chosen period starts on.
    expect(growthWindows({ from: "2026-11-15", to: "2026-12-14" }, "2026-12-11")).toEqual({
      current: { from: "2026-12-11", to: "2026-12-14" }, previous: { from: "2026-12-11", to: "2026-12-11" }, launch: "2026-12-11",
    });
    expect(growthWindows({ from: "2026-11-15", to: "2026-12-14" }, "2026-10-15")).toEqual({
      current: { from: "2026-10-15", to: "2026-12-14" }, previous: { from: "2026-10-15", to: "2026-10-15" }, launch: "2026-10-15",
    });
  });

  it("says why there is nothing to show: no ads yet, or a period that ends before launch", () => {
    expect(growthWindows({ from: "2026-11-15", to: "2026-12-14" }, null)).toEqual({ reason: "no_ads_yet", launch: null });
    expect(growthWindows({ from: "2026-11-01", to: "2026-11-30" }, "2026-12-11")).toEqual({ reason: "before_launch", launch: "2026-12-11" });
  });

  it("names the total since launch and the launch day's figure in each badge's tooltip", () => {
    const range = { from: "2026-11-15", to: "2026-12-14" };
    const w = changeWords(basis(growthWindows(range, "2026-12-11")), range, englishT, "en");
    expect(w.delta(19364, 999)).toBeCloseTo(18.383, 3);
    expect(w.note(fmt, 19364, 999)).toBe("Since launch 11 Dec – 14 Dec: 19,364 · launch day 11 Dec: 999");
    expect(w.note(fmt, 4, 0)).toBe("Since launch 11 Dec – 14 Dec: 4 · launch day 11 Dec: 0 · nothing recorded yet to measure growth from");
    expect(w.note(fmt, 0, 0, "qualifiedContacts")).toBe("Nothing recorded yet, so there is no growth to show.");
    expect(w.line).toBe("Totals: 15 Nov – 14 Dec · badges: growth since launch on 11 Dec, each figure from its first recorded day (total to date against that day) · hover a badge for both values · Dubai enquiry dates");
  });

  it("explains a missing badge instead of an unexplained dash", () => {
    const range = { from: "2026-11-15", to: "2026-12-14" };
    const w = changeWords(basis(growthWindows(range, null)), range, englishT, "en");
    expect(w.delta(5, 1)).toBeNull();
    expect(w.note(fmt, 5, 1)).toBe("No ads have run yet, so there is no growth since launch to show.");
  });

  it("measures a figure recorded later than launch from its own first day", () => {
    const range = { from: "2026-11-15", to: "2026-12-14" };
    const w = changeWords(basis(growthWindows(range, "2026-12-11")), range, englishT, "en");
    expect(w.note(fmt, 9, 3, "enquiries")).toBe("Since first recorded 12 Dec – 14 Dec: 9 · first day 12 Dec: 3");
  });
});
