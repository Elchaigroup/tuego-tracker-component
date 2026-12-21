import { afterEach, expect, test, vi } from "vitest";
import { includesReportSource, reportCampaignAliases } from "../src/lib/brands";
import { loadCavRegistrations } from "../src/server/cav-registrations";
import type { CampaignIndex } from "../src/server/campaigns";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test("report includes LinkedIn for every brand and maps the Search alias only for CAV", () => {
  expect(includesReportSource("cav", "linkedin")).toBe(true);
  expect(includesReportSource("cav", "ga4")).toBe(true);
  expect(includesReportSource("tuego", "linkedin")).toBe(true);
  expect(reportCampaignAliases("cav", "google_ads", "24557033648")).toEqual(["cav_rental_search_us"]);
  expect(reportCampaignAliases("tuego", "google_ads", "24557033648")).toEqual([]);
  expect(reportCampaignAliases("cav", "meta", "24557033648")).toEqual([]);
});

test("first-touch registrations are separate from sales, Stripe and unverified sources", async () => {
  const range = { from: "2026-10-31", to: "2026-11-29" };
  vi.stubEnv("CAV_REGISTRATION_REPORT_URL", "https://example.test/v1/measurement/registrations");
  vi.stubEnv("CAV_REGISTRATION_REPORT_TOKEN", "synthetic-only-token");
  const fetchFixture = vi.fn().mockResolvedValue(new Response(JSON.stringify({
    ...range, timeZone: "Asia/Dubai", talkToSales: 2, stripeTopUps: 1,
    rows: [
      { utmSource: "google", utmMedium: "cpc", utmCampaign: "cav_rental_search_us", utmContent: "ad", registrations: 3 },
      { utmSource: null, utmMedium: null, utmCampaign: null, utmContent: null, registrations: 1 },
    ],
  })));
  vi.stubGlobal("fetch", fetchFixture);
  const index: CampaignIndex = new Map([["google_ads:cav_rental_search_us", {
    platform: "google_ads", id: "24557033648", name: "Search", status: null,
  }]]);
  expect(await loadCavRegistrations(range, index)).toEqual({
    total: 4, unmatched: 1, byCampaign: { "google_ads:24557033648": 3 },
    byPlatform: { google_ads: 3 }, talkToSales: 2, stripeTopUps: 1,
  });
  expect(fetchFixture.mock.calls[0]?.[0].searchParams.get("from")).toBe(range.from);
  vi.stubEnv("CAV_REGISTRATION_REPORT_TOKEN", "");
  expect(await loadCavRegistrations(range, index)).toBeNull();
});
