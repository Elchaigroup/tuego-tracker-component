import { afterEach, expect, test, vi } from "vitest";
import { buildRecruitingReport } from "@tuego/core";
import * as schema from "../src/db/schema";
import { BRANDS, COMMERCIAL_BRANDS } from "../src/lib/brands";
import { loadRecruitingFigures } from "../src/server/recruiting";
import { loadDashboard } from "../src/server/reporting";
import { testBrandDb } from "./helpers";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const range = { from: "2026-11-01", to: "2026-11-30" };
const figures = {
  ...range,
  timeZone: "Asia/Dubai",
  openings: [{ id: "o1", slug: "b2b-sales-partner", title: "B2B Sales Partner", open: true }],
  rows: [
    { openingId: "o1", utmSource: "meta", utmMedium: "paid_social", utmCampaign: "recruit_b2b-sales-partner", utmContent: "ad1", applications: 3, shortlisted: 1, interviewsHeld: 0 },
    { openingId: "o1", utmSource: null, utmMedium: null, utmCampaign: null, utmContent: null, applications: 1, shortlisted: 0, interviewsHeld: 0 },
  ],
};

test("Recruiting is a brand of its own, outside the commercial ones", () => {
  expect(BRANDS.find((b) => b.id === "recruiting")).toMatchObject({ schema: "recruiting", envPrefix: "RECRUITING_" });
  expect(COMMERCIAL_BRANDS.map((b) => b.id)).toEqual(["tuego", "cav"]);
});

test("counts are read from TUEGO with the server's token, and nothing is shown when they cannot be", async () => {
  expect(await loadRecruitingFigures(range)).toBeNull(); // not configured
  vi.stubEnv("RECRUITING_REPORT_URL", "https://example.test/careers/v1/report");
  vi.stubEnv("RECRUITING_REPORT_TOKEN", "synthetic-only-token");
  const fetchFixture = vi.fn().mockResolvedValue(new Response(JSON.stringify(figures)));
  vi.stubGlobal("fetch", fetchFixture);
  expect((await loadRecruitingFigures(range))?.rows).toHaveLength(2);
  expect(fetchFixture.mock.calls[0]?.[0].searchParams.get("to")).toBe(range.to);
  expect(fetchFixture.mock.calls[0]?.[1].headers.Authorization).toBe("Bearer synthetic-only-token");

  // A report carrying anything about a person is not in the contract's shape for counts: more shortlisted than applied is refused.
  const bad = { ...figures, rows: [{ ...figures.rows[0], shortlisted: 9 }] };
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(bad))));
  expect(await loadRecruitingFigures(range)).toBeNull();
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 503 })));
  expect(await loadRecruitingFigures(range)).toBeNull();
});

test("the recruiting schema's synced spend joins TUEGO's counts by role, campaign and creative", async () => {
  const { db, close } = await testBrandDb("recruiting");
  await db.insert(schema.adCampaigns).values({ platform: "meta", id: "c1", name: "Sales partners", status: "ACTIVE", detectedUtmCampaign: ["recruit_b2b-sales-partner"] });
  await db.insert(schema.adCreatives).values({ platform: "meta", id: "ad1", campaignId: "c1", name: "Video", detectedUtmContent: ["ad1"] });
  await db.insert(schema.adInsightsDaily).values({ platform: "meta", campaignId: "c1", creativeId: "ad1", date: "2026-11-10", spend: 120, currency: "USD", impressions: 1000, clicks: 40, conversions: 7 });

  const data = await loadDashboard(db, range, { brand: "recruiting" });
  const report = buildRecruitingReport(data.insights, figures.openings, figures.rows, data.sessions);
  expect(report.roles[0]).toMatchObject({ spend: 120, platformConversions: 7, applications: 4, shortlisted: 1, interviewsHeld: 0, costPerQualifiedApplication: 120, costPerInterviewHeld: null });
  expect(report.roles[0]!.campaigns[0]!.creatives[0]).toMatchObject({ creativeId: "ad1", applications: 3, shortlisted: 1 });
  expect(report.roles[0]!.unattributed).toEqual({ applications: 1, shortlisted: 0, interviewsHeld: 0 });
  // The recruiting schema holds no enquiry, contact or reply of the commercial brands.
  expect(await db.select().from(schema.enquiries)).toEqual([]);
  await close();
});
