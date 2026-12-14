import { describe, expect, it } from "vitest";
import { generateKeyPairSync } from "node:crypto";
import { createGa4Connector, createGoogleAdsConnector, createLinkedInConnector, createMetaConnector, ConnectorError, parseServiceAccountKey } from "./index";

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
          costInLocalCurrency: "123.45", impressions: 5000, clicks: 40, landingPageClicks: 25, videoViews: 900, externalWebsiteConversions: 2,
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
      creativeId: "999", creativeName: "Video A", spend: 123.45, currency: "USD", impressions: 5000, clicks: 40, outboundClicks: 25, videoViews: 900, conversions: 2,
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
        metrics: { costMicros: "45500000", impressions: "900", clicks: "30", videoTrueviewViews: "120", conversions: 1.5 },
      }],
    }]]]);
    const g = createGoogleAdsConnector({ clientId: "c", clientSecret: "s", developerToken: "dev", loginCustomerId: "123-456-7890", fetch: impl });
    const rows = await g.fetchDailyInsights({ accessToken: "t", accountId: "111-222-3333" }, range);
    expect(rows[0]).toMatchObject({ campaignId: "7", creativeId: "70", spend: 45.5, clicks: 30, videoViews: 120, conversions: 1.5 });
    expect(JSON.parse(String(calls[0]!.init?.body)).query).toContain("metrics.video_trueview_views");
    expect(calls[0]!.url).toContain("/customers/1112223333/googleAds:searchStream");
    const headers = calls[0]!.init?.headers as Record<string, string>;
    expect(headers["developer-token"]).toBe("dev");
    expect(headers["login-customer-id"]).toBe("1234567890");
    expect(JSON.parse(String(calls[0]!.init?.body)).query).toContain("BETWEEN '2026-11-20' AND '2026-11-21'");
  });

  it("reads each ad's UTM tags from its final URL and URL suffixes", async () => {
    const body = (init?: RequestInit) => String(JSON.parse(String(init?.body)).query);
    const { impl } = mockFetch([
      [(u, i) => u.includes("searchStream") && body(i).includes("FROM campaign "), [{ results: [
        { campaign: { id: "24532780974", name: "YouTube A | Financial AI Governance", status: "ENABLED" } },
        { campaign: { id: "24543968080", name: "YouTube B | Alma HR Workflows", status: "ENABLED", finalUrlSuffix: "utm_campaign=hr_suffix" } },
      ] }]],
      [(u, i) => u.includes("searchStream") && body(i).includes("FROM ad_group_ad"), [{ results: [
        { campaign: { id: "24532780974" }, adGroupAd: { ad: { id: "832385656752", finalUrls: ["https://www.tuego.ai/contact/?utm_source=youtube&utm_campaign=tuego_uae_finance&utm_content=design_preview"] } } },
        { campaign: { id: "24543968080", finalUrlSuffix: "utm_campaign=hr_suffix" }, adGroupAd: { ad: { id: "832385684064", finalUrls: ["https://www.tuego.ai/contact/?utm_campaign=tuego_uae_hr&utm_content=alma_interview"] } } },
      ] }]],
      [(u, i) => u.includes("searchStream") && body(i).includes("FROM customer"), [{ results: [{ customer: {} }] }]],
    ]);
    const g = createGoogleAdsConnector({ clientId: "c", clientSecret: "s", fetch: impl });
    const [fin, hr] = await g.fetchCampaigns({ accessToken: "t", accountId: "9827212174" });
    expect(fin).toMatchObject({ id: "24532780974", utmCampaigns: ["tuego_uae_finance"], creatives: [{ id: "832385656752", utmContent: ["design_preview"] }] });
    expect(hr!.utmCampaigns).toEqual(["hr_suffix", "tuego_uae_hr"]);
    expect(hr!.creatives[0]!.utmContent).toEqual(["alma_interview"]);
  });

  it("works without a developer token (retired 2026-09-09)", async () => {
    const { impl, calls } = mockFetch([[(u) => u.includes("searchStream"), [{ results: [] }]]]);
    const g = createGoogleAdsConnector({ clientId: "c", clientSecret: "s", fetch: impl });
    await g.fetchDailyInsights({ accessToken: "t", accountId: "9827212174" }, range);
    expect((calls[0]!.init?.headers as Record<string, string>)["developer-token"]).toBeUndefined();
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
          actions: [{ action_type: "lead", value: "2" }, { action_type: "video_view", value: "50" }] }],
        paging: { next: page2 },
      }],
    ]);
    const m = createMetaConnector({ appId: "a", appSecret: "s", fetch: impl });
    const rows = await m.fetchDailyInsights({ accessToken: "t", accountId: "5" }, range);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ creativeId: "a1", spend: 10.5, conversions: 2, videoViews: 50 });
    expect(rows[1]).toMatchObject({ creativeId: "a2", conversions: 0 });
  });

  it("counts aggregate leads once and uses website leads when the aggregate is absent", async () => {
    const baseRow = { campaign_id: "c", campaign_name: "C", ad_name: "A", date_start: "2026-11-29" };
    const websiteLead = { action_type: "offsite_conversion.fb_pixel_lead", value: "7" };
    const { impl } = mockFetch([[(url) => url.includes("/insights"), {
      data: [
        { ...baseRow, ad_id: "a1", actions: [websiteLead, { action_type: "lead", value: "9" }] },
        { ...baseRow, ad_id: "a2", actions: [websiteLead] },
        { ...baseRow, ad_id: "a3", actions: [websiteLead, { action_type: "lead", value: "0" }] },
      ],
    }]]);
    const connector = createMetaConnector({ appId: "a", appSecret: "s", fetch: impl });
    const rows = await connector.fetchDailyInsights({ accessToken: "t", accountId: "5" }, range);
    expect(rows.map(({ conversions }) => conversions)).toEqual([9, 7, 0]);
  });

  it("reads UTM tags from each ad's url_tags and links", async () => {
    const { impl } = mockFetch([
      [(u) => u.includes("/campaigns?"), { data: [{ id: "c1", name: "HR retargeting", status: "ACTIVE" }, { id: "c2", name: "Finance", status: "ACTIVE" }] }],
      [(u) => u.includes("/ads?"), { data: [
        { id: "a1", name: "Video", campaign_id: "c1", creative: { url_tags: "utm_source=meta&utm_campaign=hr_retarget&utm_content=video_a", object_story_spec: { link_data: { link: "https://www.tuego.ai/walkthrough/#book" } } } },
        { id: "a2", name: "Flexible", campaign_id: "c2", creative: { asset_feed_spec: { link_urls: [{ website_url: "https://www.tuego.ai/walkthrough/?utm_campaign=fin_retarget#book" }] } } },
      ] }],
    ]);
    const m = createMetaConnector({ appId: "a", appSecret: "s", fetch: impl });
    const [hr, fin] = await m.fetchCampaigns({ accessToken: "t", accountId: "5" });
    expect(hr).toMatchObject({ utmCampaigns: ["hr_retarget"], creatives: [{ id: "a1", utmContent: ["video_a"] }] });
    expect(fin).toMatchObject({ utmCampaigns: ["fin_retarget"], creatives: [{ id: "a2", utmContent: [] }] });
  });
});

describe("Meta end dates", () => {
  it("shows campaigns and ads past their end date as completed, though Meta still says ACTIVE", async () => {
    const { impl } = mockFetch([
      [(u) => u.includes("/campaigns?"), { data: [
        { id: "c1", name: "General Reel", status: "ACTIVE", stop_time: "2026-12-10T15:00:00+0400" },
        { id: "c2", name: "Rental", status: "ACTIVE", stop_time: "2099-12-14T16:52:00+0400" },
      ] }],
      [(u) => u.includes("/ads?"), { data: [
        { id: "a1", name: "Reel", campaign_id: "c1", effective_status: "ACTIVE", adset: { end_time: "2099-01-01T00:00:00+0000" } },
        { id: "a2", name: "Walkthrough", campaign_id: "c2", effective_status: "ACTIVE", adset: { end_time: "2026-12-01T00:00:00+0000" } },
        { id: "a3", name: "Running", campaign_id: "c2", effective_status: "ACTIVE", adset: { end_time: "2099-01-01T00:00:00+0000" } },
        { id: "a4", name: "Paused", campaign_id: "c2", effective_status: "PAUSED", adset: { end_time: "2026-12-01T00:00:00+0000" } },
      ] }],
    ]);
    const [ended, running] = await createMetaConnector({ appId: "a", appSecret: "s", fetch: impl }).fetchCampaigns({ accessToken: "t", accountId: "5" });
    expect(ended!.status).toBe("COMPLETED");
    expect(ended!.creatives.map((c) => c.status)).toEqual(["COMPLETED"]);
    expect(running!.status).toBe("ACTIVE");
    expect(running!.creatives.map((c) => c.status)).toEqual(["COMPLETED", "ACTIVE", "PAUSED"]);
  });
});

describe("Meta partial outage", () => {
  it("syncs spend, impressions and clicks when Meta's actions service is down, marking the rows partial", async () => {
    const outage = new Response(JSON.stringify({ error: { message: "Service temporarily unavailable", type: "OAuthException", code: 2, error_subcode: 1504043, is_transient: false } }), { status: 400 });
    const impl = (async (url: string) => {
      if (String(url).includes("actions")) return outage.clone();
      return new Response(JSON.stringify({ data: [{ campaign_id: "c1", campaign_name: "C", ad_id: "a1", ad_name: "A", spend: "12.5", impressions: "1000", clicks: "20", account_currency: "AED", date_start: "2026-12-14" }] }));
    }) as unknown as typeof fetch;
    const rows = await createMetaConnector({ appId: "a", appSecret: "s", fetch: impl }).fetchDailyInsights({ accessToken: "t", accountId: "5" }, { from: "2026-12-14", to: "2026-12-14" });
    expect(rows).toEqual([expect.objectContaining({ creativeId: "a1", spend: 12.5, impressions: 1000, clicks: 20, partial: true })]);
  });
});

describe("Meta partial outage, day by day", () => {
  it("fetches one day at a time when the reduced request fails too", async () => {
    const outage = () => new Response(JSON.stringify({ error: { message: "Service temporarily unavailable", code: 2 } }), { status: 400 });
    const seen: string[] = [];
    const impl = (async (url: string) => {
      const u = decodeURIComponent(String(url));
      if (u.includes("actions")) return outage();
      const since = u.match(/"since":"([\d-]+)"/)![1]!;
      const until = u.match(/"until":"([\d-]+)"/)![1]!;
      if (since !== until) return outage();
      seen.push(since);
      return new Response(JSON.stringify({ data: [{ campaign_id: "c1", campaign_name: "C", ad_id: "a1", ad_name: "A", spend: "1", impressions: "10", clicks: "1", account_currency: "AED", date_start: since }] }));
    }) as unknown as typeof fetch;
    const rows = await createMetaConnector({ appId: "a", appSecret: "s", fetch: impl }).fetchDailyInsights({ accessToken: "t", accountId: "5" }, { from: "2026-12-12", to: "2026-12-14" });
    expect(seen).toEqual(["2026-12-12", "2026-12-13", "2026-12-14"]);
    expect(rows.map((r) => [r.date, r.partial])).toEqual([["2026-12-12", true], ["2026-12-13", true], ["2026-12-14", true]]);
  });
});

describe("GA4 connector", () => {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const key = { client_email: "tracker@project.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }).toString() };

  it("signs a service-account JWT and maps the report by campaign and ad content", async () => {
    const { impl, calls } = mockFetch([
      [(u) => u.includes("oauth2.googleapis.com/token"), { access_token: "ga-token", expires_in: 3600 }],
      [(u) => u.includes(":runReport"), {
        rows: [
          { dimensionValues: [{ value: "20261120" }, { value: "tuego_launch" }, { value: "linkedin" }, { value: "paid_social" }, { value: "910000001" }],
            metricValues: [{ value: "40" }, { value: "25" }, { value: "38" }, { value: "2" }] },
          { dimensionValues: [{ value: "20261120" }, { value: "(direct)" }, { value: "(direct)" }, { value: "(none)" }, { value: "(not set)" }],
            metricValues: [{ value: "10" }, { value: "4" }, { value: "9" }, { value: "0" }] },
        ],
      }],
    ]);
    const ga = createGa4Connector({ propertyId: "563713184", serviceAccount: key, fetch: impl });
    const rows = await ga.fetchDailyTraffic(range);
    expect(rows[0]).toEqual({ date: "2026-11-20", utmCampaign: "tuego_launch", utmSource: "linkedin", utmMedium: "paid_social", utmContent: "910000001", sessions: 40, engagedSessions: 25, totalUsers: 38, keyEvents: 2 });
    expect(rows[1]).toMatchObject({ utmCampaign: null, utmContent: null, sessions: 10 });

    const tokenCall = calls.find((c) => c.url.includes("oauth2"))!;
    const assertion = new URLSearchParams(String(tokenCall.init?.body)).get("assertion")!;
    const claims = JSON.parse(Buffer.from(assertion.split(".")[1]!, "base64url").toString());
    expect(claims).toMatchObject({ iss: key.client_email, scope: "https://www.googleapis.com/auth/analytics.readonly" });
    const report = calls.find((c) => c.url.includes(":runReport"))!;
    expect(report.url).toContain("/properties/563713184:runReport");
    expect((report.init?.headers as Record<string, string>).Authorization).toBe("Bearer ga-token");
  });

  it("parses a key given as JSON or base64", () => {
    const json = JSON.stringify(key);
    expect(parseServiceAccountKey(json).client_email).toBe(key.client_email);
    expect(parseServiceAccountKey(Buffer.from(json).toString("base64")).client_email).toBe(key.client_email);
  });
});

it("CAV imports only the canonical Meta website registration while keeping Lead separate", async () => {
  const { impl, calls } = mockFetch([[() => true, { data: [
    { campaign_id: "gcc", ad_id: "one", date_start: "2026-11-20", actions: [
      { action_type: "offsite_conversion.fb_pixel_complete_registration", value: "4" },
      { action_type: "omni_complete_registration", value: "4" },
      { action_type: "offsite_conversion.fb_pixel_lead", value: "1" },
    ] },
    { campaign_id: "gcc", ad_id: "two", date_start: "2026-11-21" },
  ] }]]);
  const meta = createMetaConnector({ appId: "a", appSecret: "s", fetch: impl, trackWebsiteRegistrations: true });
  const rows = await meta.fetchDailyInsights({ accessToken: "t", accountId: "1" }, range);
  expect(rows.map((row) => [row.metaWebsiteRegistrations, row.conversions])).toEqual([[4, 1], [0, 0]]);
  const params = new URL(calls[0]!.url).searchParams;
  expect(params.get("use_unified_attribution_setting")).toBe("true");
  expect(params.get("action_report_time")).toBe("impression");
});

describe("isoDate", () => {
  it("reads the date formats the platforms use", async () => {
    const { isoDate, earliest } = await import("./types");
    expect(isoDate(1795400000000)).toBe(new Date(1795400000000).toISOString()); // LinkedIn epoch ms
    expect(isoDate("2026-11-20 09:30:00")).toBe("2026-11-20T09:30:00.000Z"); // TikTok, Google (UTC)
    expect(isoDate("2026-11-20T10:00:00+0400")).toBe("2026-11-20T06:00:00.000Z"); // Meta
    expect(isoDate("2026-11-20")).toBe("2026-11-20T00:00:00.000Z");
    expect(isoDate("")).toBeNull();
    expect(isoDate("not a date")).toBeNull();
    expect(earliest(null, "2026-11-21T00:00:00.000Z", "2026-11-19T00:00:00.000Z")).toBe("2026-11-19T00:00:00.000Z");
  });
});
