import { describe, expect, it } from "vitest";
import {
  buildPerformanceReport,
  costPerQualified,
  isOverBenchmark,
  matchKey,
  type EnquiryRow,
  type InsightRow,
} from "./metrics";

describe("costPerQualified", () => {
  it("divides spend by unique qualified contacts, rounded to cents", () => {
    expect(costPerQualified(1000, 4)).toBe(250);
    expect(costPerQualified(100, 3)).toBe(33.33);
  });
  it("is null with no qualified contacts", () => {
    expect(costPerQualified(500, 0)).toBeNull();
  });
  it("rejects invalid input", () => {
    expect(() => costPerQualified(-1, 1)).toThrow(RangeError);
    expect(() => costPerQualified(10, 1.5)).toThrow(RangeError);
  });
});

describe("isOverBenchmark", () => {
  it("compares against US$200 by default", () => {
    expect(isOverBenchmark(400, 2)).toBe(false); // exactly 200
    expect(isOverBenchmark(401, 2)).toBe(true);
    expect(isOverBenchmark(199, 0)).toBe(false);
    expect(isOverBenchmark(201, 0)).toBe(true); // no qualified contacts and spend already above
  });
  it("accepts a custom benchmark", () => {
    expect(isOverBenchmark(300, 2, 100)).toBe(true);
  });
});

describe("matchKey", () => {
  it("trims and lower-cases, nulls empty", () => {
    expect(matchKey("  Tuego_Launch ")).toBe("tuego_launch");
    expect(matchKey("")).toBeNull();
    expect(matchKey(undefined)).toBeNull();
  });
});

const insight = (over: Partial<InsightRow>): InsightRow => ({
  platform: "linkedin",
  campaignId: "c1",
  campaignName: "Launch",
  utmCampaign: "tuego_launch",
  creativeId: "cr1",
  creativeName: "Video A",
  utmContent: "video_a",
  spend: 0,
  impressions: 0,
  clicks: 0,
  conversions: 0,
  ...over,
});

const enquiry = (over: Partial<EnquiryRow>): EnquiryRow => ({
  contactId: "p1",
  utmSource: "linkedin",
  utmMedium: "paid_social",
  utmCampaign: "tuego_launch",
  utmContent: "video_a",
  status: "new",
  isSpam: false,
  ...over,
});

describe("buildPerformanceReport", () => {
  const insights = [
    insight({ spend: 300, impressions: 10000, clicks: 100, conversions: 3 }),
    insight({ spend: 300, impressions: 9000, clicks: 80, conversions: 2 }), // second day, same creative
    insight({ creativeId: "cr2", creativeName: "Carousel", utmContent: "carousel", spend: 150, clicks: 20 }),
    insight({ platform: "google_ads", campaignId: "g1", campaignName: "Search", utmCampaign: "search_brand", creativeId: null, utmContent: null, spend: 100 }),
  ];

  it("counts one qualified enquiry per unique contact", () => {
    const report = buildPerformanceReport(insights, [
      enquiry({ contactId: "p1", status: "qualified" }),
      enquiry({ contactId: "p1", status: "new" }), // repeat submission, same contact
      enquiry({ contactId: "p2", status: "qualified" }),
      enquiry({ contactId: "p3", status: "not_qualified" }),
    ]);
    const launch = report.campaigns.find((c) => c.campaignId === "c1")!;
    expect(launch.spend).toBe(750);
    expect(launch.enquiries).toBe(4);
    expect(launch.uniqueContacts).toBe(3);
    expect(launch.qualifiedContacts).toBe(2);
    expect(launch.costPerQualified).toBe(375);
    expect(launch.overBenchmark).toBe(false);
  });

  it("counts a record with its contact withheld as an enquiry, never as a contact or a qualified contact", () => {
    const report = buildPerformanceReport(insights, [
      enquiry({ contactId: "p1", status: "qualified" }),
      enquiry({ contactId: null, status: "qualified" }),
      enquiry({ contactId: null, utmCampaign: "untagged" }),
    ]);
    const launch = report.campaigns.find((c) => c.campaignId === "c1")!;
    expect(launch).toMatchObject({ enquiries: 2, contactWithheld: 1, uniqueContacts: 1, qualifiedContacts: 1, costPerQualified: 750 });
    expect(report.totals).toMatchObject({ enquiries: 2, contactWithheld: 1, uniqueContacts: 1 });
    expect(report.unattributed).toMatchObject({ enquiries: 1, contactWithheld: 1, uniqueContacts: 0, qualifiedContacts: 0 });
    // Reports without such records keep their shape.
    expect(buildPerformanceReport(insights, [enquiry({})]).totals).not.toHaveProperty("contactWithheld");
  });

  it("splits by creative using utm_content, case-insensitively", () => {
    const report = buildPerformanceReport(insights, [
      enquiry({ contactId: "p1", utmContent: "VIDEO_A", status: "qualified" }),
      enquiry({ contactId: "p2", utmContent: "carousel", status: "qualified" }),
      enquiry({ contactId: "p3", utmContent: "unknown_ad", status: "qualified" }),
    ]);
    const launch = report.campaigns.find((c) => c.campaignId === "c1")!;
    const byName = Object.fromEntries(launch.creatives.map((c) => [c.creativeName, c]));
    expect(byName["Video A"]!.spend).toBe(600);
    expect(byName["Video A"]!.qualifiedContacts).toBe(1);
    expect(byName["Video A"]!.costPerQualified).toBe(600);
    expect(byName["Carousel"]!.costPerQualified).toBe(150);
    expect(byName["Carousel"]!.overBenchmark).toBe(false);
    expect(byName["(no matching creative)"]!.qualifiedContacts).toBe(1);
    expect(launch.qualifiedContacts).toBe(3);
    expect(launch.costPerQualified).toBe(250);
  });

  it("excludes spam and reports unattributed enquiries separately", () => {
    const report = buildPerformanceReport(insights, [
      enquiry({ contactId: "bot", status: "qualified", isSpam: true }),
      enquiry({ contactId: "org", utmCampaign: null, status: "qualified" }),
      enquiry({ contactId: "p9", utmSource: "google", utmMedium: "cpc", utmCampaign: "search_brand", status: "qualified" }),
    ]);
    expect(report.unattributed).toEqual({ enquiries: 1, uniqueContacts: 1, qualifiedContacts: 1, sessions: 0, walkthroughsHeld: 0 });
    expect(report.totals.spend).toBe(850);
    expect(report.totals.qualifiedContacts).toBe(1);
    expect(report.totals.costPerQualified).toBe(850);
  });

  it("counts a contact once in totals even across campaigns", () => {
    const report = buildPerformanceReport(insights, [
      enquiry({ contactId: "p1", status: "qualified" }),
      enquiry({ contactId: "p1", utmSource: "google", utmMedium: "cpc", utmCampaign: "search_brand", status: "qualified" }),
    ]);
    expect(report.platforms.linkedin!.spend).toBe(750);
    expect(report.platforms.linkedin!.qualifiedContacts).toBe(1);
    expect(report.platforms.google_ads!.costPerQualified).toBe(100);
    expect(report.totals.uniqueContacts).toBe(1);
    expect(report.totals.qualifiedContacts).toBe(1);
    expect(report.campaigns.every((c) => c.qualifiedContacts === 1)).toBe(true);
  });

  it("handles a campaign with no qualified contacts", () => {
    const report = buildPerformanceReport([insight({ spend: 120 })], []);
    expect(report.totals.costPerQualified).toBeNull();
    expect(report.totals.overBenchmark).toBe(false);
  });
});

describe("buildPerformanceReport aliases", () => {
  it("matches a campaign by any of its keys (explicit tag or ID)", () => {
    const report = buildPerformanceReport(
      [insight({ utmCampaign: ["tuego_launch", "c1"], utmContent: ["video_a", "cr1"], spend: 400 })],
      [
        enquiry({ contactId: "a", utmCampaign: "c1", utmContent: "cr1", status: "qualified" }),
        enquiry({ contactId: "b", utmCampaign: "tuego_launch", utmContent: "video_a", status: "qualified" }),
      ],
    );
    expect(report.unattributed.enquiries).toBe(0);
    expect(report.campaigns[0]!.utmCampaign).toBe("tuego_launch");
    expect(report.campaigns[0]!.creatives[0]!.qualifiedContacts).toBe(2);
    expect(report.totals.costPerQualified).toBe(200);
  });
});

describe("buildPerformanceReport traffic", () => {
  it("adds GA4 sessions to the matching campaign and creative, and keeps the rest unattributed", () => {
    const report = buildPerformanceReport(
      [insight({ utmCampaign: ["tuego_launch", "c1"], utmContent: ["video_a", "cr1"], spend: 100, videoViews: 40 })],
      [],
      undefined,
      [
        { utmSource: "LinkedIn", utmMedium: "paid_social", utmCampaign: "TUEGO_LAUNCH", utmContent: "cr1", sessions: 30 },
        { utmSource: "linkedin", utmMedium: "paid_social", utmCampaign: "c1", utmContent: null, sessions: 5 },
        { utmCampaign: null, utmContent: null, sessions: 200 },
      ],
    );
    const c = report.campaigns[0]!;
    expect(c.sessions).toBe(35);
    expect(c.videoViews).toBe(40);
    expect(c.creatives.find((x) => x.creativeId === "cr1")!.sessions).toBe(30);
    expect(report.totals.sessions).toBe(35);
    expect(report.unattributed.sessions).toBe(200);
    expect(report.hasTraffic).toBe(true);
  });
});


it("keeps missing and ambiguous campaign or creative tags unresolved", () => {
  const report = buildPerformanceReport([
    insight({}),
    insight({ platform: "meta", campaignId: "m1", creativeId: "m1a" }),
    insight({ platform: "meta", campaignId: "m1", creativeId: "m1b" }),
    insight({ platform: "meta", campaignId: "m1", utmCampaign: ["m1", "duplicate"], creativeId: "m1a" }),
    insight({ platform: "meta", campaignId: "m2", utmCampaign: "duplicate" }),
  ], [
    enquiry({ contactId: "paid", utmSource: "meta", walkthroughHeld: true }),
    enquiry({ contactId: "ambiguous", utmSource: "meta", utmCampaign: "duplicate" }),
    enquiry({ contactId: "organic", utmMedium: "organic" }),
    enquiry({ contactId: "unknown", utmSource: null }),
  ]);
  const meta = report.campaigns.find((campaign) => campaign.campaignId === "m1")!;
  expect(meta).toMatchObject({ enquiries: 1, walkthroughsHeld: 1 });
  expect(meta.creatives.find((creative) => creative.creativeName === "(no matching creative)"))
    .toMatchObject({ enquiries: 1, walkthroughsHeld: 1 });
  expect(report.platforms.linkedin!.enquiries).toBe(0);
  expect(report.unattributed.enquiries).toBe(3);
});

it("distinguishes a measured zero from unavailable delivery and session counts", () => {
  const report = buildPerformanceReport([
    insight({ impressions: 100, outboundClicks: 0, landingPageViews: 0 }),
    insight({ creativeId: "cr2", impressions: 20, outboundClicks: 4 }),
  ], [], undefined, [{ utmSource: "linkedin", utmMedium: "paid_social", utmCampaign: "tuego_launch", utmContent: "video_a", sessions: 0 }]);
  const campaign = report.campaigns[0]!;
  expect(campaign).toMatchObject({ outboundClicks: 4, landingPageViews: 0, measuredSessions: 0, costPerQualified: null });
  // GA4 is connected and cr2 is tagged: no sessions reached it, which is 0, not unknown.
  expect(campaign.creatives.find((creative) => creative.creativeId === "cr2")?.measuredSessions).toBe(0);
  // cr2 never reported landing page views; the campaign total still shows what cr1 reported.
  expect(campaign.creatives.find((creative) => creative.creativeId === "cr2")?.landingPageViews).toBeNull();
});

it("shows 0, not a dash, for a campaign with no delivery on a platform that reports the metric", () => {
  const report = buildPerformanceReport([
    insight({ platform: "tiktok", metadataOnly: true }),
    insight({ platform: "google_ads", campaignId: "g1", metadataOnly: true }),
  ], []);
  const tiktok = report.campaigns.find((c) => c.platform === "tiktok")!;
  const google = report.campaigns.find((c) => c.platform === "google_ads")!;
  expect(tiktok).toMatchObject({ clicks: 0, outboundClicks: 0, landingPageViews: 0, measuredSessions: null });
  expect(tiktok.creatives[0]).toMatchObject({ outboundClicks: 0, landingPageViews: 0 });
  expect(google).toMatchObject({ outboundClicks: 0, landingPageViews: null }); // Google doesn't report landing page views
});

it("never blanks a total because one day is missing a value", () => {
  const report = buildPerformanceReport([
    insight({ impressions: 100, outboundClicks: 7, landingPageViews: 5 }),
    insight({ impressions: 50, outboundClicks: undefined, landingPageViews: undefined }),
    insight({ impressions: 80, outboundClicks: 3, landingPageViews: 2 }),
  ], []);
  expect(report.campaigns[0]).toMatchObject({ outboundClicks: 10, landingPageViews: 7 });
  expect(report.totals).toMatchObject({ outboundClicks: 10, landingPageViews: 7 });
});
