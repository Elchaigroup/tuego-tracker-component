import type { AdPreview, DailyInsight, DateRange } from "@tuego/core";
import { isPlatformOutage, num, requestJson, tokenRequest } from "./http";
import { isoDate, type AdAccount, type AdPlatformConnector, type CampaignInfo, type ConnectionContext, type FetchLike } from "./types";
import { mergeUtm, utmFrom } from "./utm";

// Meta Marketing API insights. Built but switched off by default (META_ENABLED=false): Meta tagging is off for this release.

function actionCount(actions: { action_type: string; value: string }[] | undefined, type: string): number | null {
  const value = actions?.find((action) => action.action_type === type)?.value;
  return value?.trim() && Number.isSafeInteger(Number(value)) && Number(value) >= 0 ? Number(value) : null;
}

export interface MetaConfig {
  appId: string;
  appSecret: string;
  /** Graph API version, e.g. "v24.0". */
  apiVersion?: string;
  /** Explicit conversion action types. The default uses Meta's aggregate lead count with a website fallback. */
  conversionActionTypes?: string[];
  trackWebsiteRegistrations?: boolean;
  fetch?: FetchLike;
}

export const META_SCOPES = ["ads_read"] as const;

type Paged<T> = { data: T[]; paging?: { next?: string } };
type MetaAd = {
  id: string;
  name: string;
  campaign_id: string;
  created_time?: string;
  /** A fb.me link that shows the ad as people see it, without signing in. */
  preview_shareable_link?: string;
  /** Delivery status, which includes the ad set's and campaign's (ACTIVE, PAUSED, ADSET_PAUSED, ARCHIVED, …). */
  effective_status?: string;
  /** Meta keeps an ad ACTIVE after its ad set's end date; the end date says it has stopped. */
  adset?: { end_time?: string };
  creative?: {
    thumbnail_url?: string;
    effective_object_story_id?: string;
    instagram_permalink_url?: string;
    url_tags?: string;
    object_story_spec?: { link_data?: { link?: string }; video_data?: { call_to_action?: { value?: { link?: string } } } };
    asset_feed_spec?: { link_urls?: { website_url?: string; url_tags?: string }[] };
  };
};

/** True for an end time that has passed. */
export const isPast = (time: string | undefined, now: number) => {
  const t = time ? Date.parse(time) : NaN;
  return Number.isFinite(t) && t <= now;
};
/** Meta leaves campaigns and ads ACTIVE after their end date; Ads Manager shows them as completed, and so do we. */
const endedIfPast = (status: string, ended: boolean) => (ended && ["ACTIVE", "PENDING_REVIEW", "IN_PROCESS", "WITH_ISSUES", "PREAPPROVED"].includes(status) ? "COMPLETED" : status);

const httpsUrl = (v: string | undefined) => (v && /^https:\/\//.test(v) ? v : undefined);

/** The ad's preview link, its Facebook and Instagram posts, and the ad in Ads Manager. */
export function adPreview(a: MetaAd, accountId: string): AdPreview | undefined {
  const cr = a.creative ?? {};
  const story = cr.effective_object_story_id?.match(/^\d+_\d+$/) ? cr.effective_object_story_id : undefined;
  const links: AdPreview["links"] = [];
  const preview = httpsUrl(a.preview_shareable_link);
  if (preview) links.push({ kind: "preview", url: preview });
  if (story) links.push({ kind: "facebook", url: `https://www.facebook.com/${story}` });
  const ig = httpsUrl(cr.instagram_permalink_url);
  if (ig) links.push({ kind: "instagram", url: ig });
  const act = accountId.replace(/^act_/, "");
  if (/^\d+$/.test(act) && /^\d+$/.test(a.id)) {
    links.push({ kind: "manage", url: `https://adsmanager.facebook.com/adsmanager/manage/ads?act=${act}&selected_ad_ids=${a.id}` });
  }
  const thumbnailUrl = httpsUrl(cr.thumbnail_url) ?? null;
  return links.length || thumbnailUrl ? { thumbnailUrl, links } : undefined;
}

const nextDay = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

const BASIC_FIELDS = "campaign_id,campaign_name,ad_id,ad_name,spend,impressions,clicks,account_currency,date_start";
const FULL_FIELDS = `${BASIC_FIELDS},outbound_clicks,actions`;

/** How close an ad account is to Meta's call limits, as Meta last reported it. */
export interface MetaUsage {
  /** The highest usage Meta reported, 0–100 (ad account, business use case or app). */
  pct: number;
  /** Minutes until Meta lets calls through again, when it said (0 = not throttled). */
  regainMinutes: number;
  at: number;
}

// Kept on globalThis: every copy of this module in the process shares what Meta last reported per ad account.
const usageStore = globalThis as unknown as { __ttMetaUsage?: Map<string, MetaUsage> };
const usage = (usageStore.__ttMetaUsage ??= new Map<string, MetaUsage>());

/** What Meta last reported for an ad account (digits, with or without act_), or null before any call. */
export function metaUsage(accountId: string): MetaUsage | null {
  return usage.get(accountId.replace(/^act_/, "")) ?? null;
}

/**
 * Reads Meta's usage headers (x-ad-account-usage, x-business-use-case-usage, x-app-usage), which every response carries,
 * so the sync can slow down before Meta starts refusing calls. Unknown or malformed headers are ignored.
 */
export function readMetaUsage(url: string, headers: Headers, now = Date.now()): void {
  const account = url.match(/act_(\d+)/)?.[1];
  if (!account) return;
  const json = (name: string): unknown => {
    try {
      const v = headers.get(name);
      return v ? JSON.parse(v) : null;
    } catch {
      return null;
    }
  };
  let pct = 0;
  let regain = 0;
  const ad = json("x-ad-account-usage") as { acc_id_util_pct?: number; reset_time_duration?: number } | null;
  if (ad) {
    pct = Math.max(pct, Number(ad.acc_id_util_pct) || 0);
    if (Number(ad.reset_time_duration) > 0 && pct >= 100) regain = Math.max(regain, Math.ceil(Number(ad.reset_time_duration) / 60));
  }
  const buc = json("x-business-use-case-usage") as Record<string, { call_count?: number; total_cputime?: number; total_time?: number; estimated_time_to_regain_access?: number }[]> | null;
  for (const list of Object.values(buc ?? {})) {
    for (const u of Array.isArray(list) ? list : []) {
      pct = Math.max(pct, Number(u.call_count) || 0, Number(u.total_cputime) || 0, Number(u.total_time) || 0);
      regain = Math.max(regain, Number(u.estimated_time_to_regain_access) || 0);
    }
  }
  const app = json("x-app-usage") as { call_count?: number; total_cputime?: number; total_time?: number } | null;
  if (app) pct = Math.max(pct, Number(app.call_count) || 0, Number(app.total_cputime) || 0, Number(app.total_time) || 0);
  if (ad || buc || app) usage.set(account, { pct, regainMinutes: regain, at: now });
}

export function createMetaConnector(config: MetaConfig): AdPlatformConnector {
  const base = config.fetch ?? fetch;
  // Every Meta response passes its usage headers to readMetaUsage on the way.
  const f = (async (url: string, init?: RequestInit) => {
    const res = await base(url, init);
    if (res.headers) readMetaUsage(String(url), res.headers);
    return res;
  }) as typeof fetch;
  const version = config.apiVersion ?? "v24.0";
  const graph = `https://graph.facebook.com/${version}`;
  const conversionTypes = config.conversionActionTypes && new Set(config.conversionActionTypes);
  const act = (id: string) => (id.startsWith("act_") ? id : `act_${id}`);
  // Token in the Authorization header, not the query string, so it never lands in logs.
  const auth = (token: string) => ({ headers: { Authorization: `Bearer ${token}` } });

  async function getAll<T>(token: string, url: string): Promise<T[]> {
    const out: T[] = [];
    let next: string | undefined = url;
    for (let i = 0; next && i < 100; i++) {
      const page: Paged<T> = await requestJson<Paged<T>>(f, "meta", next, auth(token));
      out.push(...page.data);
      next = page.paging?.next;
    }
    return out;
  }

  async function fetchCampaigns(ctx: ConnectionContext): Promise<CampaignInfo[]> {
    const [campaigns, ads] = await Promise.all([
      getAll<{ id: string; name: string; status: string; start_time?: string; created_time?: string; stop_time?: string }>(ctx.accessToken, `${graph}/${act(ctx.accountId)}/campaigns?fields=id,name,status,start_time,stop_time,created_time&limit=200`),
      getAll<MetaAd>(ctx.accessToken, `${graph}/${act(ctx.accountId)}/ads?fields=id,name,campaign_id,created_time,effective_status,adset{end_time},preview_shareable_link,creative{url_tags,object_story_spec,asset_feed_spec,thumbnail_url,effective_object_story_id,instagram_permalink_url}&limit=200`),
    ]);
    // UTM tags come from the creative's url_tags and its landing links.
    const adTags = (a: MetaAd) => {
      const cr = a.creative ?? {};
      const spec = cr.object_story_spec;
      return utmFrom(
        cr.url_tags,
        spec?.link_data?.link,
        spec?.video_data?.call_to_action?.value?.link,
        ...(cr.asset_feed_spec?.link_urls ?? []).flatMap((l) => [l.website_url, l.url_tags]),
      );
    };
    const now = Date.now();
    return campaigns.map((c) => {
      const own = ads.filter((a) => a.campaign_id === c.id);
      const campaignEnded = isPast(c.stop_time, now);
      return {
        id: c.id,
        name: c.name,
        status: endedIfPast(c.status, campaignEnded),
        startedAt: isoDate(c.start_time ?? c.created_time),
        utmCampaigns: mergeUtm(...own.map(adTags)).campaign,
        creatives: own.map((a) => ({ id: a.id, name: a.name, utmContent: adTags(a).content, preview: adPreview(a, ctx.accountId), status: a.effective_status ? endedIfPast(a.effective_status, campaignEnded || isPast(a.adset?.end_time, now)) : null, startedAt: isoDate(a.created_time) })),
      };
    });
  }

  return {
    platform: "meta",
    scopes: META_SCOPES,

    authorizationUrl({ redirectUri, state }) {
      const p = new URLSearchParams({
        client_id: config.appId,
        redirect_uri: redirectUri,
        state,
        scope: META_SCOPES.join(","),
        response_type: "code",
      });
      return `https://www.facebook.com/${version}/dialog/oauth?${p}`;
    },

    async exchangeCode({ code, redirectUri }) {
      const short = await tokenRequest(f, "meta", `${graph}/oauth/access_token`, {
        client_id: config.appId,
        client_secret: config.appSecret,
        redirect_uri: redirectUri,
        code,
      });
      // Swap for a long-lived (~60 day) token. Meta has no refresh token; reconnect before it expires.
      return tokenRequest(f, "meta", `${graph}/oauth/access_token`, {
        grant_type: "fb_exchange_token",
        client_id: config.appId,
        client_secret: config.appSecret,
        fb_exchange_token: short.accessToken,
      });
    },

    async refresh(token) {
      return tokenRequest(f, "meta", `${graph}/oauth/access_token`, {
        grant_type: "fb_exchange_token",
        client_id: config.appId,
        client_secret: config.appSecret,
        fb_exchange_token: token,
      });
    },

    async listAccounts(accessToken): Promise<AdAccount[]> {
      const accounts = await getAll<{ id: string; name: string; currency?: string }>(accessToken, `${graph}/me/adaccounts?fields=id,name,currency&limit=200`);
      return accounts.map((a) => ({ id: a.id.replace(/^act_/, ""), name: a.name, currency: a.currency ?? null }));
    },

    fetchCampaigns,

    async fetchDailyInsights(ctx, range: DateRange): Promise<DailyInsight[]> {
      const query = (fields: string, r: DateRange = range) =>
        new URLSearchParams({
          level: "ad",
          time_increment: "1",
          time_range: JSON.stringify({ since: r.from, until: r.to }),
          fields,
          limit: "500",
          ...(config.trackWebsiteRegistrations && { use_unified_attribution_setting: "true", action_report_time: "impression" }),
        });
      type Row = {
        campaign_id: string;
        campaign_name: string;
        ad_id: string;
        ad_name: string;
        spend?: string;
        impressions?: string;
        clicks?: string;
        outbound_clicks?: { action_type: string; value: string }[];
        account_currency?: string;
        date_start: string;
        actions?: { action_type: string; value: string }[];
      };
      let rows: Row[];
      try {
        rows = await getAll<Row>(ctx.accessToken, `${graph}/${act(ctx.accountId)}/insights?${query(FULL_FIELDS)}`);
      } catch (err) {
        // When Meta's actions service is down ("Service temporarily unavailable" for outbound clicks, actions and video
        // views) spend, impressions and clicks still answer: sync those, and keep the rest as last known.
        if (!isPlatformOutage(err)) throw err;
        let basic: Row[];
        try {
          basic = await getAll<Row>(ctx.accessToken, `${graph}/${act(ctx.accountId)}/insights?${query(BASIC_FIELDS)}`);
        } catch (again) {
          // Meta's trouble comes and goes per request: a day at a time usually gets through. Any day that still fails
          // fails the sync, which then keeps every day as it was.
          if (!isPlatformOutage(again)) throw again;
          basic = [];
          for (let d = range.from; d <= range.to; d = nextDay(d)) {
            basic.push(...(await getAll<Row>(ctx.accessToken, `${graph}/${act(ctx.accountId)}/insights?${query(BASIC_FIELDS, { from: d, to: d })}`)));
          }
        }
        return basic.map((r) => ({
          platform: "meta" as const,
          date: r.date_start,
          campaignId: r.campaign_id,
          campaignName: r.campaign_name,
          creativeId: r.ad_id,
          creativeName: r.ad_name,
          spend: num(r.spend),
          currency: r.account_currency ?? "USD",
          impressions: num(r.impressions),
          clicks: num(r.clicks),
          videoViews: 0,
          conversions: 0,
          partial: true,
        }));
      }
      return rows.map((r) => {
        const actions = r.actions ?? [];
        // Meta's aggregate lead action already includes the website pixel leads.
        const conversions = conversionTypes
          ? actions.filter((action) => conversionTypes.has(action.action_type)).reduce((sum, action) => sum + num(action.value), 0)
          : num(actions.find((action) => action.action_type === "lead")?.value
              ?? actions.find((action) => action.action_type === "offsite_conversion.fb_pixel_lead")?.value);
        return {
          platform: "meta",
          date: r.date_start,
          campaignId: r.campaign_id,
          campaignName: r.campaign_name,
          creativeId: r.ad_id,
          creativeName: r.ad_name,
          spend: num(r.spend),
          currency: r.account_currency ?? "USD",
          impressions: num(r.impressions),
          clicks: num(r.clicks),
          // Meta leaves an action out of the row when it didn't happen that day: missing means 0.
          outboundClicks: actionCount(r.outbound_clicks, "outbound_click") ?? 0,
          landingPageViews: actionCount(actions, "landing_page_view") ?? 0,
          ...(config.trackWebsiteRegistrations && {
            metaWebsiteRegistrations: actionCount(actions, "offsite_conversion.fb_pixel_complete_registration") ?? 0,
          }),
          videoViews: actions.filter((a) => a.action_type === "video_view").reduce((s, a) => s + num(a.value), 0),
          conversions,
        };
      });
    },
  };
}
