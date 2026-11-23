import type { DailyInsight, DateRange } from "@tuego/core";
import { num, requestJson, tokenRequest } from "./http";
import type { AdAccount, AdPlatformConnector, CampaignInfo, ConnectionContext, FetchLike } from "./types";

// Meta Marketing API insights. Built but switched off by default (META_ENABLED=false): Meta tagging is off for this release.

export interface MetaConfig {
  appId: string;
  appSecret: string;
  /** Graph API version, e.g. "v24.0". */
  apiVersion?: string;
  /** Action types counted as conversions. */
  conversionActionTypes?: string[];
  fetch?: FetchLike;
}

export const META_SCOPES = ["ads_read"] as const;

type Paged<T> = { data: T[]; paging?: { next?: string } };

export function createMetaConnector(config: MetaConfig): AdPlatformConnector {
  const f = config.fetch ?? fetch;
  const version = config.apiVersion ?? "v24.0";
  const graph = `https://graph.facebook.com/${version}`;
  const conversionTypes = new Set(config.conversionActionTypes ?? ["offsite_conversion.fb_pixel_lead", "lead"]);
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
      getAll<{ id: string; name: string; status: string }>(ctx.accessToken, `${graph}/${act(ctx.accountId)}/campaigns?fields=id,name,status&limit=200`),
      getAll<{ id: string; name: string; campaign_id: string }>(ctx.accessToken, `${graph}/${act(ctx.accountId)}/ads?fields=id,name,campaign_id&limit=200`),
    ]);
    return campaigns.map((c) => ({
      id: c.id,
      name: c.name,
      status: c.status,
      creatives: ads.filter((a) => a.campaign_id === c.id).map((a) => ({ id: a.id, name: a.name })),
    }));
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
      const params = new URLSearchParams({
        level: "ad",
        time_increment: "1",
        time_range: JSON.stringify({ since: range.from, until: range.to }),
        fields: "campaign_id,campaign_name,ad_id,ad_name,spend,impressions,clicks,actions,account_currency,date_start",
        limit: "500",
      });
      const rows = await getAll<{
        campaign_id: string;
        campaign_name: string;
        ad_id: string;
        ad_name: string;
        spend?: string;
        impressions?: string;
        clicks?: string;
        account_currency?: string;
        date_start: string;
        actions?: { action_type: string; value: string }[];
      }>(ctx.accessToken, `${graph}/${act(ctx.accountId)}/insights?${params}`);
      return rows.map((r) => ({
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
        videoViews: (r.actions ?? []).filter((a) => a.action_type === "video_view").reduce((s, a) => s + num(a.value), 0),
        conversions: (r.actions ?? []).filter((a) => conversionTypes.has(a.action_type)).reduce((s, a) => s + num(a.value), 0),
      }));
    },
  };
}
