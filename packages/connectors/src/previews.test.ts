import { describe, expect, it } from "vitest";
import { createGoogleAdsConnector } from "./google-ads";
import { creativePreview } from "./linkedin";
import { adPreview } from "./meta";

const body = (init?: RequestInit) => String(JSON.parse(String(init?.body)).query);
const json = (v: unknown) => new Response(JSON.stringify(v), { status: 200 });

describe("ad previews", () => {
  it("links Google video ads to their YouTube videos, with a thumbnail", async () => {
    const impl = (async (_url: string, init?: RequestInit) => {
      const q = body(init);
      if (q.includes("FROM campaign ")) return json([{ results: [{ campaign: { id: "1", name: "YouTube B", status: "ENABLED" } }] }]);
      if (q.includes("video_responsive_ad")) {
        return json([{ results: [
          { adGroupAd: { ad: { id: "11", videoResponsiveAd: { videos: [{ asset: "customers/9/assets/a1" }, { asset: "customers/9/assets/a1" }] } } } },
          { adGroupAd: { ad: { id: "12", videoAd: { video: { asset: "customers/9/assets/a2" } } } } },
          { adGroupAd: { ad: { id: "13" } } },
        ] }]);
      }
      if (q.includes("FROM ad_group_ad")) {
        return json([{ results: ["11", "12", "13"].map((id) => ({ campaign: { id: "1" }, adGroupAd: { ad: { id } } })) }]);
      }
      if (q.includes("FROM asset")) {
        return json([{ results: [
          { asset: { resourceName: "customers/9/assets/a1", youtubeVideoAsset: { youtubeVideoId: "IcOOicgxfhQ" } } },
          { asset: { resourceName: "customers/9/assets/a2", youtubeVideoAsset: { youtubeVideoId: "bad id!" } } },
        ] }]);
      }
      return json([{ results: [{ customer: {} }] }]);
    }) as typeof fetch;
    const g = createGoogleAdsConnector({ clientId: "c", clientSecret: "s", fetch: impl });
    const [campaign] = await g.fetchCampaigns({ accessToken: "t", accountId: "9" });
    const byId = Object.fromEntries(campaign!.creatives.map((c) => [c.id, c.preview]));
    expect(byId["11"]).toEqual({
      thumbnailUrl: "https://i.ytimg.com/vi/IcOOicgxfhQ/mqdefault.jpg",
      links: [
        { kind: "video", url: "https://www.youtube.com/watch?v=IcOOicgxfhQ" },
        { kind: "manage", url: "https://ads.google.com/aw/ads?campaignId=1&__e=9" },
      ],
    });
    // An unusable video ID and an ad without video still open in Google Ads.
    const manageOnly = { thumbnailUrl: null, links: [{ kind: "manage", url: "https://ads.google.com/aw/ads?campaignId=1&__e=9" }] };
    expect(byId["12"]).toEqual(manageOnly);
    expect(byId["13"]).toEqual(manageOnly);
  });

  it("still syncs Google campaigns when the preview fields are refused", async () => {
    const impl = (async (_url: string, init?: RequestInit) => {
      const q = body(init);
      if (q.includes("FROM campaign ")) return json([{ results: [{ campaign: { id: "1", name: "C", status: "ENABLED" } }] }]);
      if (q.includes("video_responsive_ad") || q.includes("FROM asset")) return new Response('{"error":"unrecognized field"}', { status: 400 });
      if (q.includes("FROM ad_group_ad")) return json([{ results: [{ campaign: { id: "1" }, adGroupAd: { ad: { id: "11" } } }] }]);
      return json([{ results: [{ customer: {} }] }]);
    }) as typeof fetch;
    const g = createGoogleAdsConnector({ clientId: "c", clientSecret: "s", fetch: impl });
    const [campaign] = await g.fetchCampaigns({ accessToken: "t", accountId: "9" });
    expect(campaign!.creatives).toEqual([expect.objectContaining({ id: "11", preview: { thumbnailUrl: null, links: [{ kind: "manage", url: "https://ads.google.com/aw/ads?campaignId=1&__e=9" }] } })]);
  });

  it("gives a Meta ad its preview link, posts and Ads Manager link", () => {
    const p = adPreview(
      {
        id: "120253049007870389",
        name: "Sales Outreach",
        campaign_id: "c",
        preview_shareable_link: "https://fb.me/1WhQbd6GuGrxLCx",
        creative: { thumbnail_url: "https://scontent.xx.fbcdn.net/t.jpg", effective_object_story_id: "117078987955455_1163200456686205", instagram_permalink_url: "https://www.instagram.com/p/DgSr4g0Mz5E/" },
      },
      "act_1013431500584975",
    );
    expect(p).toEqual({
      thumbnailUrl: "https://scontent.xx.fbcdn.net/t.jpg",
      links: [
        { kind: "preview", url: "https://fb.me/1WhQbd6GuGrxLCx" },
        { kind: "facebook", url: "https://www.facebook.com/117078987955455_1163200456686205" },
        { kind: "instagram", url: "https://www.instagram.com/p/DgSr4g0Mz5E/" },
        { kind: "manage", url: "https://adsmanager.facebook.com/adsmanager/manage/ads?act=1013431500584975&selected_ad_ids=120253049007870389" },
      ],
    });
    // Only https links are kept.
    expect(adPreview({ id: "x", name: "n", campaign_id: "c", preview_shareable_link: "javascript:alert(1)" }, "abc")).toBeUndefined();
  });

  it("links a LinkedIn creative to its post and to Campaign Manager", () => {
    expect(creativePreview({ id: "urn:li:sponsoredCreative:1", campaign: "urn:li:sponsoredCampaign:2", content: { reference: "urn:li:share:7300" } }, "513", "2")).toEqual({
      thumbnailUrl: null,
      links: [
        { kind: "linkedin", url: "https://www.linkedin.com/feed/update/urn:li:share:7300" },
        { kind: "manage", url: "https://www.linkedin.com/campaignmanager/accounts/513/campaigns/2/creatives" },
      ],
    });
  });
});
