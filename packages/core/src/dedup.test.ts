import { describe, expect, it } from "vitest";
import { normaliseEmail, rollupContacts } from "./dedup";
import { enquiryPayloadSchema, isHoneypotFilled } from "./ingest-schema";
import { trailingRange } from "./jobs";

describe("normaliseEmail", () => {
  it("lower-cases and trims", () => {
    expect(normaliseEmail("  Jane.Doe@Acme.AE ")).toBe("jane.doe@acme.ae");
  });
  it("drops +tags on any domain but keeps dots on corporate domains", () => {
    expect(normaliseEmail("jane.doe+ads@acme.ae")).toBe("jane.doe@acme.ae");
  });
  it("ignores dots for gmail and maps googlemail", () => {
    expect(normaliseEmail("Jane.Doe+x@googlemail.com")).toBe("janedoe@gmail.com");
  });
});

describe("rollupContacts", () => {
  it("collapses repeat submissions into one contact and skips spam", () => {
    const rows = rollupContacts([
      { contactId: "a", status: "new", isSpam: false, submittedAt: "2026-11-02T10:00:00Z" },
      { contactId: "a", status: "qualified", isSpam: false, submittedAt: "2026-11-01T10:00:00Z" },
      { contactId: "b", status: "qualified", isSpam: true, submittedAt: "2026-11-01T10:00:00Z" },
    ]);
    expect(rows).toEqual([{ contactId: "a", enquiries: 2, firstSubmittedAt: "2026-11-01T10:00:00Z", qualified: true }]);
  });
});

const valid = {
  submission_id: "6f1c1d2e-8a4b-4c3d-9e2f-0a1b2c3d4e5f",
  submitted_at: "2026-11-23T08:00:00.000Z",
  site: "tuego.ai",
  form: "walkthrough",
  fields: {
    full_name: "Sample Person",
    work_email: "sample@example.com",
    company: "Sample Co",
    role: "COO",
    city: "dubai",
    company_size: "51-200",
    workflow: "operations",
  },
  attribution: { utm_campaign: "launch", referrer: "" },
  consent: { analytics: true, marketing: false },
  honeypot: "",
};

describe("enquiryPayloadSchema", () => {
  it("accepts the site's payload and nulls empty attribution", () => {
    const parsed = enquiryPayloadSchema.parse(valid);
    expect(parsed.attribution.utm_campaign).toBe("launch");
    expect(parsed.attribution.referrer).toBeNull();
    expect(isHoneypotFilled(parsed)).toBe(false);
  });
  it("rejects unknown enum values", () => {
    const bad = { ...valid, fields: { ...valid.fields, city: "sharjah" } };
    expect(enquiryPayloadSchema.safeParse(bad).success).toBe(false);
  });
  it("detects a filled honeypot", () => {
    expect(isHoneypotFilled({ honeypot: "http://spam" })).toBe(true);
  });
});

describe("trailingRange", () => {
  it("covers the last full days and today so far", () => {
    expect(trailingRange(3, new Date("2026-11-23T12:00:00Z"))).toEqual({ from: "2026-11-20", to: "2026-11-23" });
  });
});
