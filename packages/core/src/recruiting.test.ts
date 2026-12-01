import { expect, test } from "vitest";
import type { InsightRow } from "./metrics";
import { buildRecruitingReport, recruitingLink, type RecruitingOpening, type RecruitingRow } from "./recruiting";

const sales: RecruitingOpening = { id: "o-sales", slug: "b2b-sales-partner", title: "B2B Sales Partner", open: true };
const media: RecruitingOpening = { id: "o-media", slug: "paid-media-intern", title: "Paid Media & Lead Generation Intern", open: true };

const ad = (over: Partial<InsightRow>): InsightRow => ({
  platform: "meta", campaignId: "c-sales", campaignName: "Sales partners", utmCampaign: ["recruit_b2b-sales-partner", "c-sales"],
  creativeId: "ad1", creativeName: "Video", utmContent: ["ad1"], spend: 0, impressions: 0, clicks: 0, conversions: 0, ...over,
});
const row = (over: Partial<RecruitingRow>): RecruitingRow => ({
  openingId: sales.id, utmSource: "meta", utmMedium: "paid_social", utmCampaign: "recruit_b2b-sales-partner", utmContent: "ad1",
  applications: 0, shortlisted: 0, interviewsHeld: 0, ...over,
});

test("spend and saved applications by role, campaign and creative, with Meta's conversions kept apart", () => {
  const report = buildRecruitingReport(
    [ad({ spend: 300, conversions: 9 }), ad({ creativeId: "ad2", creativeName: "Image", utmContent: ["ad2"], spend: 100, conversions: 1 })],
    [sales, media],
    [row({ applications: 4, shortlisted: 2, interviewsHeld: 1 }), row({ utmContent: "ad2", applications: 1 })],
  );
  const role = report.roles[0]!;
  expect(role).toMatchObject({ spend: 400, platformConversions: 10, applications: 5, shortlisted: 2, interviewsHeld: 1, costPerQualifiedApplication: 200, costPerInterviewHeld: 400 });
  expect(role.campaigns[0]!.creatives.map((c) => [c.creativeId, c.applications, c.shortlisted, c.costPerQualifiedApplication])).toEqual([["ad1", 4, 2, 150], ["ad2", 1, 0, null]]);
  // The other role has no spend and no applications: both costs are not calculable, never zero.
  expect(report.roles[1]).toMatchObject({ spend: 0, applications: 0, costPerQualifiedApplication: null, costPerInterviewHeld: null });
  expect(report.totals).toMatchObject({ spend: 400, applications: 5, shortlisted: 2, interviewsHeld: 1 });
});

test("an application with no matching link is unattributed and still counts for its role", () => {
  const report = buildRecruitingReport(
    [ad({ spend: 50 })],
    [sales],
    [row({ applications: 1, shortlisted: 1 }), row({ utmSource: null, utmMedium: null, utmCampaign: null, utmContent: null, applications: 2, shortlisted: 1, interviewsHeld: 1 })],
  );
  expect(report.roles[0]!.unattributed).toEqual({ applications: 2, shortlisted: 1, interviewsHeld: 1 });
  expect(report.roles[0]).toMatchObject({ applications: 3, shortlisted: 2, costPerQualifiedApplication: 25 });
  expect(report.roles[0]!.campaigns[0]).toMatchObject({ applications: 1, shortlisted: 1 });
  expect(report.unattributed).toEqual({ applications: 2, shortlisted: 1, interviewsHeld: 1 });
});

test("a campaign with no role tag keeps its spend out of every role", () => {
  const report = buildRecruitingReport([ad({ campaignId: "c-x", campaignName: "Untagged", utmCampaign: ["c-x"], spend: 70 })], [sales], []);
  expect(report.roles[0]!.spend).toBe(0);
  expect(report.untagged.map((c) => [c.campaignName, c.spend])).toEqual([["Untagged", 70]]);
  expect(report.totals.spend).toBe(70);
});

test("one link per role and creative, with campaign tags only", () => {
  expect(recruitingLink("https://elchaigroup.com/careers/", "b2b-sales-partner", "meta", "ad1")).toBe(
    "https://elchaigroup.com/careers/b2b-sales-partner?utm_source=meta&utm_medium=paid_social&utm_campaign=recruit_b2b-sales-partner&utm_content=ad1",
  );
});
