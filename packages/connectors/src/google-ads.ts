import type { AdPreview, DailyInsight, DateRange } from "@tuego/core";
import { num, requestJson, tokenRequest } from "./http";
import { isoDate, type AdAccount, type AdPlatformConnector, type CampaignInfo, type ConnectionContext, type FetchLike } from "./types";
import { mergeUtm, utmFrom } from "./utm";

// Google Ads API over REST with GAQL. Access is granted per Google Cloud project (developer tokens were
// retired on 2026-09-09; the header is now optional and ignored). Needs an OAuth client from a project
// with Explorer, Basic or Standard access.

export interface GoogleAdsConfig {
  clientId: string;
  clientSecret: string;
  /** Legacy developer token. Optional: sent only when set, ignored by Google since 2026-09-09. */
  developerToken?: string | null;
  /** Manager (MCC) account ID, digits only, when the client account is reached through a manager. */
  loginCustomerId?: string | null;
  /** e.g. "v26". Google retires versions about a year after release. */
  apiVersion?: string;
  fetch?: FetchLike;
}

export const GOOGLE_ADS_SCOPES = ["https://www.googleapis.com/auth/adwords"] as const;

const digits = (id: string) => id.replace(/\D/g, "");

/** Adds the link to the campaign's ads in Google Ads, so every ad, video or not, can be opened there. */
export function withManage(preview: AdPreview | undefined, accountId: string, campaignId: string): AdPreview | undefined {
  const customer = accountId.replace(/\D/g, "");
  if (!customer || !/^\d+$/.test(campaignId)) return preview;
  const manage = { kind: "manage" as const, url: `https://ads.google.com/aw/ads?campaignId=${campaignId}&__e=${customer}` };
  return { thumbnailUrl: preview?.thumbnailUrl ?? null, links: [...(preview?.links ?? []), manage] };
}

export function createGoogleAdsConnector(config: GoogleAdsConfig): AdPlatformConnector {
  const f = config.fetch ?? fetch;
  const base = `https://googleads.googleapis.com/${config.apiVersion ?? "v26"}`;
  const headers = (token: string): Record<string, string> => ({
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
    ...(config.developerToken ? { "developer-token": config.developerToken } : {}),
    ...(config.loginCustomerId ? { "login-customer-id": digits(config.loginCustomerId) } : {}),
  });

  async function gaql<T>(ctx: ConnectionContext, query: string): Promise<T[]> {
    const batches = await requestJson<{ results?: T[] }[]>(
      f,
      "google_ads",
      `${base}/customers/${digits(ctx.accountId)}/googleAds:searchStream`,
      { method: "POST", headers: headers(ctx.accessToken), body: JSON.stringify({ query }) },
    );
    return batches.flatMap((b) => b.results ?? []);
  }

  /**
   * YouTube videos behind video ads (video responsive and in-stream): a thumbnail and a link to each video.
   * Optional: if Google refuses these fields, the sync carries on without previews.
   */
  async function videoPreviews(ctx: ConnectionContext): Promise<Map<string, AdPreview>> {
    type VideoAdRow = {
      adGroupAd: { ad: { id: string; videoAd?: { video?: { asset?: string } }; videoResponsiveAd?: { videos?: { asset?: string }[] } } };
    };
    type AssetRow = { asset: { resourceName: string; youtubeVideoAsset?: { youtubeVideoId?: string } } };
    const out = new Map<string, AdPreview>();
    try {
      const [ads, assets] = await Promise.all([
        gaql<VideoAdRow>(
          ctx,
          "SELECT ad_group_ad.ad.id, ad_group_ad.ad.video_ad.video.asset, ad_group_ad.ad.video_responsive_ad.videos " +
            "FROM ad_group_ad WHERE ad_group_ad.status != 'REMOVED'",
        ),
        gaql<AssetRow>(ctx, "SELECT asset.resource_name, asset.youtube_video_asset.youtube_video_id FROM asset WHERE asset.type = 'YOUTUBE_VIDEO'"),
      ]);
      const videoId = new Map(assets.map((a) => [a.asset.resourceName, a.asset.youtubeVideoAsset?.youtubeVideoId]));
      for (const row of ads) {
        const ad = row.adGroupAd.ad;
        const ids = [ad.videoAd?.video?.asset, ...(ad.videoResponsiveAd?.videos ?? []).map((v) => v.asset)]
          .map((r) => (r ? videoId.get(r) : undefined))
          .filter((v): v is string => Boolean(v && /^[\w-]{6,20}$/.test(v)));
        const unique = [...new Set(ids)];
        if (unique.length) {
          out.set(String(ad.id), {
            thumbnailUrl: `https://i.ytimg.com/vi/${unique[0]}/mqdefault.jpg`,
            links: unique.map((v) => ({ kind: "video", url: `https://www.youtube.com/watch?v=${v}` })),
          });
        }
      }
    } catch {
      // Previews are a convenience; spend and clicks still sync.
    }
    return out;
  }

  async function fetchCampaigns(ctx: ConnectionContext): Promise<CampaignInfo[]> {
    type Row = { campaign: { id: string; name: string; status: string; servingStatus?: string; finalUrlSuffix?: string; startDateTime?: string } };
    type AdRow = {
      campaign: { id: string; finalUrlSuffix?: string };
      adGroup?: { finalUrlSuffix?: string; status?: string };
      adGroupAd: { status?: string; ad: { id: string; name?: string; finalUrls?: string[]; finalUrlSuffix?: string } };
    };
    type CustomerRow = { customer: { finalUrlSuffix?: string } };
    // UTM tags come from each ad's final URLs plus any URL suffix set on the ad, ad group, campaign or account.
    const [campaigns, ads, customer] = await Promise.all([
      gaql<Row>(ctx, "SELECT campaign.id, campaign.name, campaign.status, campaign.serving_status, campaign.final_url_suffix, campaign.start_date_time FROM campaign WHERE campaign.status != 'REMOVED'"),
      gaql<AdRow>(
        ctx,
        "SELECT campaign.id, campaign.final_url_suffix, ad_group.final_url_suffix, ad_group.status, ad_group_ad.status, ad_group_ad.ad.id, ad_group_ad.ad.name, " +
          "ad_group_ad.ad.final_urls, ad_group_ad.ad.final_url_suffix FROM ad_group_ad WHERE ad_group_ad.status != 'REMOVED'",
      ),
      gaql<CustomerRow>(ctx, "SELECT customer.final_url_suffix FROM customer"),
    ]);
    const accountSuffix = customer[0]?.customer.finalUrlSuffix;
    const previews = await videoPreviews(ctx);
    const adTags = (a: AdRow) =>
      utmFrom(...(a.adGroupAd.ad.finalUrls ?? []), a.adGroupAd.ad.finalUrlSuffix, a.adGroup?.finalUrlSuffix, a.campaign.finalUrlSuffix, accountSuffix);
    return campaigns.map((r) => {
      const own = ads.filter((a) => String(a.campaign.id) === String(r.campaign.id));
      const tags = mergeUtm(utmFrom(r.campaign.finalUrlSuffix, accountSuffix), ...own.map(adTags));
      return {
        id: String(r.campaign.id),
        name: r.campaign.name,
        // An enabled campaign past its end date stays ENABLED in Google; its serving status says it has ended.
        status: r.campaign.status === "ENABLED" && r.campaign.servingStatus === "ENDED" ? "ENDED" : r.campaign.status,
        startedAt: isoDate(r.campaign.startDateTime),
        utmCampaigns: tags.campaign,
        creatives: own.map((a) => ({
          id: String(a.adGroupAd.ad.id),
          name: a.adGroupAd.ad.name || null,
          utmContent: adTags(a).content,
          preview: withManage(previews.get(String(a.adGroupAd.ad.id)), ctx.accountId, String(r.campaign.id)),
          // An ad in a paused ad group or a paused campaign doesn't run either.
          status:
            a.adGroupAd.status !== "ENABLED" ? (a.adGroupAd.status ?? null)
            : a.adGroup?.status === "PAUSED" || r.campaign.status === "PAUSED" ? "PAUSED"
            : r.campaign.servingStatus === "ENDED" ? "ENDED"
            : "ENABLED",
        })),
      };
    });
  }

  return {
    platform: "google_ads",
    scopes: GOOGLE_ADS_SCOPES,

    authorizationUrl({ redirectUri, state }) {
      const p = new URLSearchParams({
        response_type: "code",
        client_id: config.clientId,
        redirect_uri: redirectUri,
        state,
        scope: GOOGLE_ADS_SCOPES.join(" "),
        access_type: "offline",
        prompt: "consent",
        include_granted_scopes: "true",
      });
      return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
    },

    exchangeCode({ code, redirectUri }) {
      return tokenRequest(f, "google_ads", "https://oauth2.googleapis.com/token", {
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
        client_id: config.clientId,
        client_secret: config.clientSecret,
      });
    },

    refresh(refreshToken) {
      return tokenRequest(f, "google_ads", "https://oauth2.googleapis.com/token", {
        grant_type: "refresh_token",
        refresh_token: refreshToken,
        client_id: config.clientId,
        client_secret: config.clientSecret,
      });
    },

    async listAccounts(accessToken): Promise<AdAccount[]> {
      const data = await requestJson<{ resourceNames?: string[] }>(f, "google_ads", `${base}/customers:listAccessibleCustomers`, {
        headers: headers(accessToken),
      });
      return (data.resourceNames ?? []).map((rn) => {
        const id = rn.split("/")[1] ?? rn;
        return { id, name: `Customer ${id}` };
      });
    },

    fetchCampaigns,

    async fetchDailyInsights(ctx, range: DateRange): Promise<DailyInsight[]> {
      type Row = {
        customer: { currencyCode?: string };
        campaign: { id: string; name: string };
        adGroupAd: { ad: { id: string; name?: string } };
        segments: { date: string };
        metrics: { costMicros?: string; impressions?: string; clicks?: string; videoTrueviewViews?: string; conversions?: number };
      };
      const rows = await gaql<Row>(
        ctx,
        `SELECT customer.currency_code, campaign.id, campaign.name, ad_group_ad.ad.id, ad_group_ad.ad.name, segments.date, ` +
          `metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.video_trueview_views, metrics.conversions FROM ad_group_ad ` +
          `WHERE segments.date BETWEEN '${range.from}' AND '${range.to}'`,
      );
      return rows.map((r) => ({
        platform: "google_ads",
        date: r.segments.date,
        campaignId: String(r.campaign.id),
        campaignName: r.campaign.name,
        creativeId: String(r.adGroupAd.ad.id),
        creativeName: r.adGroupAd.ad.name || null,
        spend: num(r.metrics.costMicros) / 1_000_000,
        currency: r.customer.currencyCode ?? "USD",
        impressions: num(r.metrics.impressions),
        clicks: num(r.metrics.clicks),
        outboundClicks: num(r.metrics.clicks), // a Google Ads click goes to the ad's landing page
        videoViews: num(r.metrics.videoTrueviewViews),
        conversions: num(r.metrics.conversions),
      }));
    },
  };
}
