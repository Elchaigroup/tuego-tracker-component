import { describe, expect, it } from "vitest";
import { createTikTokConnector, ttStatus } from "./tiktok";

type Call = { url: URL; init?: RequestInit };

function mock(handler: (url: URL, init?: RequestInit) => unknown) {
  const calls: Call[] = [];
  const impl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push({ url, init });
    const data = handler(url, init);
    if (data === undefined) return new Response("not found", { status: 404 });
    return new Response(JSON.stringify(data));
  }) as typeof fetch;
  return { impl, calls };
}

const ok = (data: unknown) => ({ code: 0, message: "OK", data });
const config = { appId: "app1", appSecret: "sec1" };
const ctx = { accessToken: "tok", accountId: "7714243006689394740" };

const manage = { thumbnailUrl: null, links: [{ kind: "manage", url: "https://ads.tiktok.com/i18n/perf/creative?aadvid=7714243006689394740" }] };

describe("TikTok connector", () => {
  it("exchanges the auth code for a token that never expires, and lists advertisers", async () => {
    const { impl, calls } = mock((url) =>
      url.pathname.endsWith("/oauth2/access_token/") ? ok({ access_token: "long-lived", scope: [4, 5] })
      : url.pathname.endsWith("/oauth2/advertiser/get/") ? ok({ list: [{ advertiser_id: "7714243006689394740", advertiser_name: "Elchai_kndp9n" }] })
      : undefined,
    );
    const tt = createTikTokConnector({ ...config, fetch: impl });
    const tokens = await tt.exchangeCode({ code: "abc", redirectUri: "https://x/cb" });
    expect(tokens).toMatchObject({ accessToken: "long-lived", refreshToken: null, expiresAt: null });
    expect(JSON.parse(String(calls[0]!.init!.body))).toEqual({ app_id: "app1", secret: "sec1", auth_code: "abc" });
    expect(await tt.listAccounts("long-lived")).toEqual([{ id: "7714243006689394740", name: "Elchai_kndp9n" }]);
    expect((calls[1]!.init!.headers as Record<string, string>)["Access-Token"]).toBe("long-lived");
  });

  it("reads campaigns and ads with status and utm tags, skipping deleted ones", async () => {
    const { impl } = mock((url) => {
      if (url.pathname.endsWith("/campaign/get/")) {
        return ok({
          list: [
            { campaign_id: "1", campaign_name: "TUEGO UAE Video", operation_status: "ENABLE", secondary_status: "CAMPAIGN_STATUS_ENABLE", create_time: "2026-11-19 08:00:00" },
            { campaign_id: "2", campaign_name: "Old", operation_status: "DISABLE", secondary_status: "CAMPAIGN_STATUS_DELETE" },
          ],
          page_info: { page: 1, total_page: 1 },
        });
      }
      if (url.pathname.endsWith("/ad/get/")) {
        return ok({
          list: [
            { ad_id: "11", ad_name: "Walkthrough 15s", campaign_id: "1", operation_status: "ENABLE", secondary_status: "AD_STATUS_DELIVERY_OK", create_time: "2026-11-20 09:30:00", landing_page_url: "https://www.tuego.ai/walkthrough?utm_source=tiktok&utm_campaign=tuego-uae&utm_content=walkthrough-15s" },
            { ad_id: "12", ad_name: "HR 30s", campaign_id: "1", operation_status: "DISABLE", secondary_status: "AD_STATUS_DISABLE" },
            { ad_id: "13", campaign_id: "1", operation_status: "DISABLE", secondary_status: "AD_STATUS_DELETE" },
          ],
          page_info: { page: 1, total_page: 1 },
        });
      }
      return undefined;
    });
    const campaigns = await createTikTokConnector({ ...config, fetch: impl }).fetchCampaigns(ctx);
    expect(campaigns).toEqual([{
      id: "1", name: "TUEGO UAE Video", status: "ACTIVE", utmCampaigns: ["tuego-uae"], startedAt: "2026-11-19T08:00:00.000Z",
      creatives: [
        { id: "11", name: "Walkthrough 15s", utmContent: ["walkthrough-15s"], status: "ACTIVE", startedAt: "2026-11-20T09:30:00.000Z", preview: manage },
        { id: "12", name: "HR 30s", utmContent: [], status: "PAUSED", startedAt: null, preview: manage },
      ],
    }]);
  });

  it("reads the daily ad report in 30-day windows and across pages", async () => {
    const { impl, calls } = mock((url) => {
      if (url.pathname.endsWith("/ad/get/") || url.pathname.endsWith("/adgroup/get/")) return ok({ list: [] });
      if (!url.pathname.endsWith("/report/integrated/get/")) return undefined;
      const page = Number(url.searchParams.get("page"));
      const row = (day: string, ad: string, spend: string) => ({
        dimensions: { ad_id: ad, stat_time_day: `${day} 00:00:00` },
        metrics: { campaign_id: "1", campaign_name: "TUEGO UAE Video", ad_name: `Ad ${ad}`, currency: "AED", spend, impressions: "1000", clicks: "20", total_landing_page_view: "15", conversion: "1", video_play_actions: "400" },
      });
      if (url.searchParams.get("start_date") === "2026-11-01") {
        return ok({ list: page === 1 ? [row("2026-11-20", "11", "50.5")] : [row("2026-11-21", "11", "0"), { ...row("2026-11-22", "12", "0"), metrics: { ...row("x", "12", "0").metrics, impressions: "0", clicks: "0" } }], page_info: { page, total_page: 2 } });
      }
      return ok({ list: [], page_info: { page: 1, total_page: 1 } });
    });
    const rows = await createTikTokConnector({ ...config, fetch: impl }).fetchDailyInsights(ctx, { from: "2026-11-01", to: "2026-12-03" });
    expect(rows).toEqual([
      { platform: "tiktok", date: "2026-11-20", campaignId: "1", campaignName: "TUEGO UAE Video", creativeId: "11", creativeName: "Ad 11", spend: 50.5, currency: "AED", impressions: 1000, clicks: 20, outboundClicks: 20, landingPageViews: 15, videoViews: 400, conversions: 1 },
      { platform: "tiktok", date: "2026-11-21", campaignId: "1", campaignName: "TUEGO UAE Video", creativeId: "11", creativeName: "Ad 11", spend: 0, currency: "AED", impressions: 1000, clicks: 20, outboundClicks: 20, landingPageViews: 15, videoViews: 400, conversions: 1 },
    ]);
    const windows = calls.filter((c) => c.url.pathname.includes("/report/")).map((c) => [c.url.searchParams.get("start_date"), c.url.searchParams.get("end_date")]);
    expect(windows).toContainEqual(["2026-11-01", "2026-11-30"]);
    expect(windows).toContainEqual(["2026-12-01", "2026-12-03"]);
    expect(JSON.parse(calls[0]!.url.searchParams.get("dimensions")!)).toEqual(["ad_id", "stat_time_day"]);
    expect(calls[0]!.url.searchParams.get("data_level")).toBe("AUCTION_AD");
  });

  it("does not count landing page views as conversions", async () => {
    const { impl } = mock((url) => {
      if (url.pathname.endsWith("/ad/get/")) return ok({ list: [{ ad_id: "11", campaign_id: "1", adgroup_id: "g1" }, { ad_id: "12", campaign_id: "1", adgroup_id: "g2" }] });
      if (url.pathname.endsWith("/adgroup/get/")) return ok({ list: [{ adgroup_id: "g1", optimization_goal: "TRAFFIC_LANDING_PAGE_VIEW" }, { adgroup_id: "g2", optimization_goal: "CONVERT" }] });
      return ok({ list: ["11", "12"].map((ad) => ({ dimensions: { ad_id: ad, stat_time_day: "2026-12-08 00:00:00" }, metrics: { campaign_id: "1", spend: "9", clicks: "50", total_landing_page_view: "40", conversion: "40" } })) });
    });
    const rows = await createTikTokConnector({ ...config, fetch: impl }).fetchDailyInsights(ctx, { from: "2026-12-08", to: "2026-12-08" });
    expect(rows.map((r) => [r.creativeId, r.landingPageViews, r.conversions])).toEqual([["11", 40, 0], ["12", 40, 40]]);
  });

  it("links each ad to its video in TikTok's player, with the cover as thumbnail when TikTok allows it", async () => {
    const ads = [
      { ad_id: "11", campaign_id: "1", tiktok_item_id: "7717301705494269192", video_id: "v1" },
      { ad_id: "12", campaign_id: "1", tiktok_item_id: "7716503213318409473", video_id: null },
    ];
    const run = (videoInfo: unknown) => {
      const { impl } = mock((url) =>
        url.pathname.endsWith("/campaign/get/") ? ok({ list: [{ campaign_id: "1", campaign_name: "C", operation_status: "ENABLE" }] })
        : url.pathname.endsWith("/ad/get/") ? ok({ list: ads })
        : url.pathname.endsWith("/file/video/ad/info/") ? videoInfo
        : undefined,
      );
      return createTikTokConnector({ ...config, fetch: impl }).fetchCampaigns(ctx).then(([c]) => c!.creatives.map((cr) => cr.preview));
    };
    const player = (id: string) => ({ kind: "video", url: `https://www.tiktok.com/player/v1/${id}` });
    expect(await run(ok({ list: [{ video_id: "v1", video_cover_url: "https://p16.tiktokcdn.com/cover.jpg" }] }))).toEqual([
      { thumbnailUrl: "https://p16.tiktokcdn.com/cover.jpg", links: [player("7717301705494269192"), manage.links[0]] },
      { thumbnailUrl: null, links: [player("7716503213318409473"), manage.links[0]] },
    ]);
    // Without TikTok's creative permission the links stay and there is no thumbnail.
    const refused = await run({ code: 40001, message: "advertiser does not grant you /file/video/ad/info/:GET permission" });
    expect(refused.map((p) => p?.thumbnailUrl)).toEqual([null, null]);
    expect(refused[0]!.links[0]).toEqual(player("7717301705494269192"));
  });

  it("treats a non-zero code as an error even with HTTP 200", async () => {
    const { impl } = mock(() => ({ code: 40105, message: "Access token is invalid" }));
    await expect(createTikTokConnector({ ...config, fetch: impl }).fetchCampaigns(ctx)).rejects.toThrow(/40105/);
  });

  it("builds the advertiser authorisation link and maps statuses", () => {
    const url = new URL(createTikTokConnector(config).authorizationUrl({ redirectUri: "https://x/api/connect/tiktok/callback", state: "s1" }));
    expect(url.origin + url.pathname).toBe("https://business-api.tiktok.com/portal/auth");
    expect(Object.fromEntries(url.searchParams)).toEqual({ app_id: "app1", state: "s1", redirect_uri: "https://x/api/connect/tiktok/callback" });
    expect([
      ttStatus("ENABLE", "AD_STATUS_DELIVERY_OK"), ttStatus("DISABLE", "AD_STATUS_DISABLE"), ttStatus("ENABLE", "AD_STATUS_CAMPAIGN_DISABLE"),
      ttStatus("DISABLE", "CAMPAIGN_STATUS_DELETE"), ttStatus("ENABLE", "AD_STATUS_NOT_START"), ttStatus("ENABLE", "AD_STATUS_BALANCE_EXCEED"),
      ttStatus("ENABLE", "AD_STATUS_DONE"),
    ]).toEqual(["ACTIVE", "PAUSED", "PAUSED", "REMOVED", "PENDING", "AD_STATUS_BALANCE_EXCEED", "COMPLETED"]);
  });
});
