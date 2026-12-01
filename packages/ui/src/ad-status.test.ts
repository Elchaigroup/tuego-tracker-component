import { describe, expect, it } from "vitest";
import { adIsOpen, adState } from "./StatusBadge";

describe("ad status", () => {
  it("treats running and about-to-run ads as open, and paused, archived or removed ads as closed", () => {
    for (const s of ["ACTIVE", "ENABLED", "PENDING_REVIEW", "IN_PROCESS", "WITH_ISSUES", null, ""]) expect(adIsOpen(s)).toBe(true);
    for (const s of ["PAUSED", "ADSET_PAUSED", "CAMPAIGN_PAUSED", "ARCHIVED", "DELETED", "REMOVED", "DISAPPROVED"]) expect(adIsOpen(s)).toBe(false);
    expect(adState("ARCHIVED")).toBe("ended");
    expect(adState("PAUSED")).toBe("paused");
  });
});
