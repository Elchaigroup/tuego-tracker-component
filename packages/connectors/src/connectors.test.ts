import { describe, expect, it } from "vitest";
import { createGoogleAdsConnector, createLinkedInConnector, createMetaConnector, ConnectorError } from "./index";

type Route = [match: (url: string, init?: RequestInit) => boolean, body: unknown, status?: number];

function mockFetch(routes: Route[]) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const impl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    const route = routes.find(([m]) => m(url, init));
    if (!route) return new Response("not found", { status: 404 });
    return new Response(JSON.stringify(route[1]), { status: route[2] ?? 200 });
  }) as typeof fetch;
  return { impl, calls };
}

const range = { from: "2026-11-20", to: "2026-11-21" };

describe("LinkedIn connector", () => {
  it("maps adAnalytics by campaign and creative", async () => {
    const { impl, calls } = mockFetch([
      [(u) => u.includes("/adAnalytics"), {
        elements: [{
          pivotValues: ["urn:li:sponsoredCampaign:111", "urn:li:sponsoredCreative:999"],
          dateRange: { start: { year: 2026, month: 11, day: 20 }, end: { year: 2026, month: 11, day: 20 } },
          costInLocalCurrency: "123.45", impressions: 5000, clicks: 40, externalWebsiteConversions: 2,
        }],
      }],
      [(u) => u.includes("/adCampaigns"), { elements: [{ id: 111, name: "TUEGO Launch", status: "ACTIVE" }] }],
      [(u) => u.includes("/creatives"), { elements: [{ id: "urn:li:sponsoredCreative:999", campaign: "urn:li:sponsoredCampaign:111", name: "Video A" }] }],
      [(u) => /adAccounts\/42$/.test(u), { currency: "USD" }],
    ]);
    const li = createLinkedInConnector({ clientId: "id", clientSecret: "s", fetch: impl });
    const rows = await li.fetchDailyInsights({ accessToken: "t", accountId: "42" }, range);
    expect(rows).toEqual([{
      platform: "linkedin", date: "2026-11-20", campaignId: "111", campaignName: "TUEGO Launch",
      creativeId: "999", creativeName: "Video A", spend: 123.45, currency: "USD", impressions: 5000, clicks: 40, conversions: 2,
    }]);
    const analytics = calls.find((c) => c.url.includes("/adAnalytics"))!;
    expect(analytics.url).toContain("pivots=List(CAMPAIGN,CREATIVE)");
    expect(analytics.url).toContain("dateRange=(start:(year:2026,month:11,day:20),end:(year:2026,month:11,day:21))");
    expect(analytics.url).toContain("accounts=List(urn%3Ali%3AsponsoredAccount%3A42)");
    expect((analytics.init?.headers as Record<string, string>)["LinkedIn-Version"]).toMatch(/^\d{6}$/);
  });

  it("builds an authorization URL with the ads scopes", () => {
    const li = createLinkedInConnector({ clientId: "abc", clientSecret: "s" });
    const url = new URL(li.authorizationUrl({ redirectUri: "https://x/cb", state: "st" }));
    expect(url.searchParams.get("scope")).toBe("r_ads r_ads_reporting");
    expect(url.searchParams.get("state")).toBe("st");
  });

  it("raises ConnectorError on API errors", async () => {
    const { impl } = mockFetch([[() => true, { message: "nope" }, 401]]);
    const li = createLinkedInConnector({ clientId: "id", clientSecret: "s", fetch: impl });
    await expect(li.fetchCampaigns({ accessToken: "t", accountId: "1" })).rejects.toBeInstanceOf(ConnectorError);
  });
});

describe("Google Ads connector", () => {
  it("runs GAQL and converts micros", async () => {
    const { impl, calls } = mockFetch([[(u) => u.includes("searchStream"), [{
      results: [{
        customer: { currencyCode: "USD" },
        campaign: { id: "7", name: "Search Brand" },
        adGroupAd: { ad: { id: "70", name: "RSA 1" } },
        segments: { date: "2026-11-20" },
        metrics: { costMicros: "45500000", impressions: "900", clicks: "30", conversions: 1.5 },
      }],
    }]]]);
    const g = createGoogleAdsConnector({ clientId: "c", clientSecret: "s", developerToken: "dev", loginCustomerId: "123-456-7890", fetch: impl });
    const rows = await g.fetchDailyInsights({ accessToken: "t", accountId: "111-222-3333" }, range);
    expect(rows[0]).toMatchObject({ campaignId: "7", creativeId: "70", spend: 45.5, clicks: 30, conversions: 1.5 });
    expect(calls[0]!.url).toContain("/customers/1112223333/googleAds:searchStream");
    const headers = calls[0]!.init?.headers as Record<string, string>;
    expect(headers["developer-token"]).toBe("dev");
    expect(headers["login-customer-id"]).toBe("1234567890");
    expect(JSON.parse(String(calls[0]!.init?.body)).query).toContain("BETWEEN '2026-11-20' AND '2026-11-21'");
  });

  it("asks for offline access so a refresh token is issued", () => {
    const g = createGoogleAdsConnector({ clientId: "c", clientSecret: "s", developerToken: "d" });
    const url = new URL(g.authorizationUrl({ redirectUri: "https://x/cb", state: "s" }));
    expect(url.searchParams.get("access_type")).toBe("offline");
    expect(url.searchParams.get("scope")).toBe("https://www.googleapis.com/auth/adwords");
  });
});

describe("Meta connector", () => {
  it("follows paging and counts lead actions as conversions", async () => {
    const page2 = "https://graph.facebook.com/v24.0/act_5/insights?after=abc";
    const { impl } = mockFetch([
      [(u) => u === page2, { data: [{ campaign_id: "c", campaign_name: "C", ad_id: "a2", ad_name: "A2", spend: "5", impressions: "10", clicks: "1", date_start: "2026-11-21" }] }],
      [(u) => u.includes("/insights"), {
        data: [{ campaign_id: "c", campaign_name: "C", ad_id: "a1", ad_name: "A1", spend: "10.5", impressions: "100", clicks: "4", date_start: "2026-11-20",
          actions: [{ action_type: "lead", value: "2" }, { action_type: "link_click", value: "4" }] }],
        paging: { next: page2 },
      }],
    ]);
    const m = createMetaConnector({ appId: "a", appSecret: "s", fetch: impl });
    const rows = await m.fetchDailyInsights({ accessToken: "t", accountId: "5" }, range);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ creativeId: "a1", spend: 10.5, conversions: 2 });
    expect(rows[1]).toMatchObject({ creativeId: "a2", conversions: 0 });
  });
});
