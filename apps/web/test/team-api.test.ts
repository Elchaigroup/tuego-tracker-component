import { describe, expect, it } from "vitest";
import { BUILT_IN_BRANDS } from "@/lib/brands";
import { fillTemplate, pickTemplate, toApiEnquiry } from "@/server/team-api";

const tpl = (topic: string, subject: string, body: string) => ({ topic, subject, body, updatedBy: null, updatedAt: "2026-11-28T00:00:00Z" });

const enquiry = {
  id: "0b7c1d8e-1111-4222-8333-444455556666",
  fullName: "  Sara  Khan ",
  workEmail: "sara@acme.example",
  company: "Acme",
  role: "HR Director",
  phone: null,
  city: "dubai",
  companySize: "51-200",
  workflow: "hr_hiring",
  improve: "Screening takes too long",
  form: "walkthrough",
  landingUrl: "https://example.com/",
  utmCampaign: "hr",
  consentMarketing: false,
  status: "new",
  receivedAt: "2026-11-28T10:00:00Z",
  repliedAt: null,
  repliedBy: null,
} as unknown as Parameters<typeof toApiEnquiry>[0];

describe("team API replies", () => {
  it("fills known placeholders and leaves unknown ones visible", () => {
    expect(fillTemplate("Hi {first_name} at {company} {oops}", { first_name: "Sara", company: "Acme" })).toBe("Hi Sara at Acme {oops}");
  });

  it("uses the topic's reply, else the fallback, else none", () => {
    const hr = tpl("hr_hiring", "HR", "");
    const fallback = tpl("default", "Default", "");
    expect(pickTemplate([fallback, hr], "hr_hiring")).toBe(hr);
    expect(pickTemplate([fallback, hr], "operations")).toBe(fallback);
    expect(pickTemplate([hr], "operations")).toBeNull();
  });

  it("returns the client, the enquiry and the filled-in reply", () => {
    const out = toApiEnquiry(enquiry, [tpl("hr_hiring", "Your {brand} walkthrough, {first_name}", "Hi {first_name},\nabout {topic} in {city}.")], BUILT_IN_BRANDS[0]);
    expect(out.client).toMatchObject({ first_name: "Sara", email: "sara@acme.example", city: "Dubai" });
    expect(out.enquiry).toMatchObject({ topic: "hr_hiring", topic_label: "HR & hiring", message: "Screening takes too long" });
    expect(out.reply).toEqual({
      to: "sara@acme.example",
      subject: "Your TUEGO walkthrough, Sara",
      body: "Hi Sara,\nabout HR & hiring in Dubai.",
      template: "hr_hiring",
    });
  });

  it("sends no reply when no template applies", () => {
    expect(toApiEnquiry(enquiry, [], BUILT_IN_BRANDS[0]).reply).toBeNull();
  });
});

describe("isoUtc", () => {
  it("turns Postgres times into ISO UTC", async () => {
    const { isoUtc } = await import("@/server/team-api");
    expect(isoUtc("2026-11-28 11:12:00.04388+04")).toBe("2026-11-28T07:12:00.043Z");
    expect(isoUtc("2026-11-28T10:00:00Z")).toBe("2026-11-28T10:00:00.000Z");
    expect(isoUtc("2026-11-28 10:00:00+05:30")).toBe("2026-11-28T04:30:00.000Z");
    expect(isoUtc(null)).toBeNull();
  });
});
