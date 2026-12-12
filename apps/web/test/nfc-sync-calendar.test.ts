import { describe, expect, it } from "vitest";
import { trailingRange } from "@tuego/core";
import { syncRange } from "../src/server/sync-range";

describe("NFC reporting day", () => {
  it.each([
    ["2026-12-12T23:59:59+04:00", "2026-12-05", "2026-12-12"],
    ["2026-12-13T00:00:00+04:00", "2026-12-06", "2026-12-13"],
    ["2026-12-13T00:01:00+04:00", "2026-12-06", "2026-12-13"],
    ["2026-12-12T21:20:00Z", "2026-12-06", "2026-12-13"],
    ["2026-12-13T03:59:59+04:00", "2026-12-06", "2026-12-13"],
    ["2026-12-13T04:00:00+04:00", "2026-12-06", "2026-12-13"],
    ["2026-12-13T04:01:00+04:00", "2026-12-06", "2026-12-13"],
    ["2027-01-01T00:00:00+04:00", "2026-12-25", "2027-01-01"],
    ["2028-03-01T00:00:00+04:00", "2028-02-23", "2028-03-01"],
  ])("includes the local day at %s", (iso, from, to) => {
    expect(syncRange("nfc", 7, new Date(iso))).toEqual({ from, to });
  });

  it("supports today-only runs and retries without shifting other brands", () => {
    const now = new Date("2026-12-12T21:20:00Z");
    const expected = { from: "2026-12-13", to: "2026-12-13" };
    expect(syncRange("nfc", 0, now)).toEqual(expected);
    expect(syncRange("other", 7, now)).toEqual(trailingRange(7, now));
    expect(syncRange("nfc", 0, now)).toEqual(expected);
    expect(now.toISOString()).toBe("2026-12-12T21:20:00.000Z");
  });
});
