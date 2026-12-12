import type { AdPreview, DailyInsight, DateRange } from "@tuego/core";
import { num, requestJson } from "./http";
import { isoDate, ConnectorError, type AdAccount, type AdPlatformConnector, type CampaignInfo, type ConnectionContext, type FetchLike, type TokenSet } from "./types";
import { mergeUtm, utmFrom } from "./utm";

// TikTok API for Business (Marketing API) v1.3, read-only: advertisers, campaigns, ads and a daily ad report.
// An advertiser authorises our app in TikTok; the access token it returns does not expire (it lasts until the
// advertiser revokes it), so there is no refresh. Every response is {code, message, data}: code 0 means success,
// anything else is an error even with HTTP 200.

export interface TikTokConfig {
  appId: string;
  appSecret: string;
  fetch?: FetchLike;
}

/** Scopes are chosen when the app is created in the TikTok developer portal, not in the sign-in link. */
export const TIKTOK_SCOPES = ["ad_account_management", "ads_management_read", "reporting"] as const;

const API = "https://business-api.tiktok.com/open_api/v1.3";
const PAGE_SIZE = 1000;
/** Days per report request; TikTok limits how long a daily report's date range can be. */
const REPORT_DAYS = 30;

type Envelope<T> = { code: number; message?: string; request_id?: string; data?: T };
type Page<T> = { list?: T[]; page_info?: { page?: number; total_page?: number } };
type TtCampaign = { campaign_id: string; campaign_name: string; operation_status?: string; secondary_status?: string; create_time?: string };
type TtAd = {
  ad_id: string;
  ad_name?: string;
  campaign_id: string;
  adgroup_id?: string;
  operation_status?: string;
  secondary_status?: string;
  create_time?: string;
  landing_page_url?: string | null;
  landing_page_urls?: { landing_page_url?: string }[] | null;
  /** The TikTok post the ad plays (Spark ads and ads posted from a TikTok account). */
  tiktok_item_id?: string | null;
  video_id?: string | null;
};
type TtVideo = { video_id: string; video_cover_url?: string; poster_url?: string };
type TtAdGroup = { adgroup_id: string; optimization_goal?: string };
type TtReportRow = { dimensions: { ad_id?: string; stat_time_day?: string }; metrics: Record<string, string | number | undefined> };

/**
 * TikTok's statuses in the tracker's terms. A campaign or ad switched off is PAUSED; deleted is REMOVED; one that is
 * switched on but not delivering (not approved, budget used up, ended) keeps TikTok's own secondary status.
 */
export function ttStatus(operation?: string, secondary?: string): string | null {
  const s = (secondary ?? "").toUpperCase();
  if (s.includes("DELETE")) return "REMOVED";
  if ((operation ?? "").toUpperCase() === "DISABLE" || s.endsWith("_DISABLE")) return "PAUSED";
  if (s.endsWith("_DELIVERY_OK") || s.endsWith("_ENABLE") || (!s && (operation ?? "").toUpperCase() === "ENABLE")) return "ACTIVE";
  if (s.includes("NOT_START") || s.includes("REVIEW") || s.includes("AUDIT")) return "PENDING";
  if (s.endsWith("_DONE") || s.endsWith("_TIME_DONE")) return "COMPLETED";
  return s || (operation ? operation.toUpperCase() : null);
}

/**
 * Goals that buy attention, not results. For an ad group with one of these, TikTok's "conversion" is the goal itself (a landing
 * page view, a click, a video view), so it isn't counted as a conversion. The figure is already shown as page views or clicks.
 */
const NOT_A_RESULT = new Set(["TRAFFIC_LANDING_PAGE_VIEW", "CLICK", "REACH", "SHOW", "VIDEO_VIEW", "ENGAGED_VIEW", "ENGAGED_VIEW_FIFTEEN", "FOLLOWERS", "PROFILE_VIEWS", "PAGE_VISIT", "ENGAGEMENT_SESSION"]);

const httpsUrl = (v: string | null | undefined) => (v && /^https:\/\//.test(v) ? v : undefined);

/**
 * The ad's video in TikTok's own player (it plays without signing in, also for ad-only posts), the ad in TikTok Ads Manager,
 * and the video's cover as the thumbnail when TikTok gives it.
 */
export function ttAdPreview(a: TtAd, advertiserId: string, cover?: string): AdPreview | undefined {
  const links: AdPreview["links"] = [];
  const item = a.tiktok_item_id ? String(a.tiktok_item_id) : "";
  if (/^\d+$/.test(item)) links.push({ kind: "video", url: `https://www.tiktok.com/player/v1/${item}` });
  if (/^\d+$/.test(advertiserId)) links.push({ kind: "manage", url: `https://ads.tiktok.com/i18n/perf/creative?aadvid=${advertiserId}` });
  const thumbnailUrl = httpsUrl(cover) ?? null;
  return links.length || thumbnailUrl ? { thumbnailUrl, links } : undefined;
}

function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function createTikTokConnector(config: TikTokConfig): AdPlatformConnector {
  const f = config.fetch ?? fetch;

  async function call<T>(token: string | null, path: string, params: Record<string, unknown>, method: "GET" | "POST" = "GET"): Promise<T> {
    const url = new URL(`${API}${path}`);
    const headers: Record<string, string> = { "Content-Type": "application/json", ...(token ? { "Access-Token": token } : {}) };
    let init: RequestInit = { method, headers };
    if (method === "GET") {
      for (const [k, v] of Object.entries(params)) if (v !== undefined) url.searchParams.set(k, typeof v === "string" ? v : JSON.stringify(v));
    } else init = { ...init, body: JSON.stringify(params) };
    const res = await requestJson<Envelope<T>>(f, "tiktok", url.toString(), init);
    if (res.code !== 0) throw new ConnectorError(`TikTok API error ${res.code}: ${res.message ?? "unknown"}`, "tiktok", 200, JSON.stringify(res).slice(0, 2000));
    return res.data as T;
  }

  async function all<T>(token: string, path: string, params: Record<string, unknown>): Promise<T[]> {
    const out: T[] = [];
    for (let page = 1; page <= 50; page++) {
      const data = await call<Page<T>>(token, path, { ...params, page, page_size: PAGE_SIZE });
      out.push(...(data.list ?? []));
      if (!data.page_info?.total_page || page >= data.page_info.total_page) break;
    }
    return out;
  }

  /**
   * Video covers, as thumbnails. Optional: reading video files needs TikTok's creative permission, which an advertiser may not
   * have granted; without it the ads keep their links and show no thumbnail.
   */
  async function videoCovers(ctx: ConnectionContext, ads: TtAd[]): Promise<Map<string, string>> {
    const ids = [...new Set(ads.map((a) => a.video_id).filter((v): v is string => !!v))];
    const out = new Map<string, string>();
    try {
      for (let i = 0; i < ids.length; i += 60) {
        const data = await call<{ list?: TtVideo[] }>(ctx.accessToken, "/file/video/ad/info/", { advertiser_id: ctx.accountId, video_ids: ids.slice(i, i + 60) });
        for (const v of data.list ?? []) {
          const url = httpsUrl(v.video_cover_url) ?? httpsUrl(v.poster_url);
          if (url) out.set(String(v.video_id), url);
        }
      }
    } catch {
      // Previews are a convenience; campaigns and spend still sync.
    }
    return out;
  }

  async function fetchCampaigns(ctx: ConnectionContext): Promise<CampaignInfo[]> {
    const advertiser_id = ctx.accountId;
    const [campaigns, ads] = await Promise.all([
      all<TtCampaign>(ctx.accessToken, "/campaign/get/", { advertiser_id }),
      all<TtAd>(ctx.accessToken, "/ad/get/", { advertiser_id }),
    ]);
    const covers = await videoCovers(ctx, ads);
    const adTags = (a: TtAd) => utmFrom(a.landing_page_url, ...(a.landing_page_urls ?? []).map((u) => u.landing_page_url));
    return campaigns
      .map((c) => ({ c, status: ttStatus(c.operation_status, c.secondary_status) }))
      .filter(({ status }) => status !== "REMOVED")
      .map(({ c, status }) => {
        const own = ads.filter((a) => String(a.campaign_id) === String(c.campaign_id) && ttStatus(a.operation_status, a.secondary_status) !== "REMOVED");
        return {
          id: String(c.campaign_id),
          name: c.campaign_name,
          status: status ?? "UNKNOWN",
          startedAt: isoDate(c.create_time),
          utmCampaigns: mergeUtm(...own.map(adTags)).campaign,
          creatives: own.map((a) => ({
            id: String(a.ad_id),
            name: a.ad_name || null,
            utmContent: adTags(a).content,
            preview: ttAdPreview(a, String(advertiser_id), a.video_id ? covers.get(a.video_id) : undefined),
            status: ttStatus(a.operation_status, a.secondary_status),
            startedAt: isoDate(a.create_time),
          })),
        };
      });
  }

  /** What each ad's group is set to buy. An ad that isn't listed any more keeps TikTok's own figure. */
  async function adGoals(ctx: ConnectionContext): Promise<Map<string, string>> {
    const advertiser_id = ctx.accountId;
    const [ads, groups] = await Promise.all([
      all<TtAd>(ctx.accessToken, "/ad/get/", { advertiser_id }),
      all<TtAdGroup>(ctx.accessToken, "/adgroup/get/", { advertiser_id }),
    ]);
    const goal = new Map(groups.map((g) => [String(g.adgroup_id), g.optimization_goal ?? ""]));
    return new Map(ads.map((a) => [String(a.ad_id), goal.get(String(a.adgroup_id)) ?? ""]));
  }

  async function fetchDailyInsights(ctx: ConnectionContext, range: DateRange): Promise<DailyInsight[]> {
    const advertiser_id = ctx.accountId;
    const rows: TtReportRow[] = [];
    for (let start = range.from; start <= range.to; start = addDays(start, REPORT_DAYS)) {
      const end = addDays(start, REPORT_DAYS - 1) < range.to ? addDays(start, REPORT_DAYS - 1) : range.to;
      rows.push(
        ...(await all<TtReportRow>(ctx.accessToken, "/report/integrated/get/", {
          advertiser_id,
          report_type: "BASIC",
          data_level: "AUCTION_AD",
          dimensions: ["ad_id", "stat_time_day"],
          metrics: ["campaign_id", "campaign_name", "ad_name", "currency", "spend", "impressions", "clicks", "total_landing_page_view", "conversion", "video_play_actions"],
          start_date: start,
          end_date: end,
        })),
      );
    }
    const goals = rows.length ? await adGoals(ctx) : new Map<string, string>();
    return rows
      .filter((r) => r.dimensions.ad_id && r.dimensions.stat_time_day && r.metrics.campaign_id)
      .map((r) => ({
        platform: "tiktok" as const,
        date: String(r.dimensions.stat_time_day).slice(0, 10),
        campaignId: String(r.metrics.campaign_id),
        campaignName: String(r.metrics.campaign_name ?? ""),
        creativeId: String(r.dimensions.ad_id),
        creativeName: r.metrics.ad_name ? String(r.metrics.ad_name) : null,
        spend: num(r.metrics.spend),
        currency: r.metrics.currency ? String(r.metrics.currency) : "USD",
        impressions: num(r.metrics.impressions),
        clicks: num(r.metrics.clicks),
        // TikTok's clicks are destination clicks: each one leaves TikTok for the ad's landing page.
        outboundClicks: num(r.metrics.clicks),
        landingPageViews: num(r.metrics.total_landing_page_view),
        videoViews: num(r.metrics.video_play_actions),
        conversions: NOT_A_RESULT.has(goals.get(String(r.dimensions.ad_id)) ?? "") ? 0 : num(r.metrics.conversion),
      }))
      .filter((r) => r.spend > 0 || r.impressions > 0 || r.clicks > 0);
  }

  return {
    platform: "tiktok",
    scopes: TIKTOK_SCOPES,

    authorizationUrl({ redirectUri, state }) {
      const p = new URLSearchParams({ app_id: config.appId, state, redirect_uri: redirectUri });
      return `https://business-api.tiktok.com/portal/auth?${p}`;
    },

    async exchangeCode({ code }): Promise<TokenSet> {
      const data = await call<{ access_token: string; scope?: number[] | string[] }>(null, "/oauth2/access_token/", { app_id: config.appId, secret: config.appSecret, auth_code: code }, "POST");
      // The token lasts until the advertiser revokes it: no expiry, no refresh token.
      return { accessToken: data.access_token, refreshToken: null, expiresAt: null, scope: data.scope ? data.scope.join(",") : null };
    },

    async refresh(): Promise<TokenSet> {
      throw new ConnectorError("TikTok tokens do not expire; if access was revoked, connect TikTok again in Settings.", "tiktok");
    },

    async listAccounts(accessToken): Promise<AdAccount[]> {
      const data = await call<{ list?: { advertiser_id: string | number; advertiser_name?: string }[] }>(accessToken, "/oauth2/advertiser/get/", { app_id: config.appId, secret: config.appSecret });
      return (data.list ?? []).map((a) => ({ id: String(a.advertiser_id), name: a.advertiser_name || String(a.advertiser_id) }));
    },

    fetchCampaigns,
    fetchDailyInsights,
  };
}
