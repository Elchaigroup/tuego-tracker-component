import type { AdPreview, DailyInsight, DateRange } from "@tuego/core";
import { num, requestJson, tokenRequest } from "./http";
import { isoDate, type AdAccount, type AdPlatformConnector, type CampaignInfo, type ConnectionContext, type FetchLike } from "./types";

// LinkedIn Marketing API (versioned REST). Needs Marketing Developer Platform access with the
// Advertising API product; see docs/connect-platforms.md.

export interface LinkedInConfig {
  clientId: string;
  clientSecret: string;
  /** LinkedIn-Version header, YYYYMM. Versions are retired after about a year. */
  apiVersion?: string;
  fetch?: FetchLike;
}

export const LINKEDIN_SCOPES = ["r_ads", "r_ads_reporting"] as const;
const API = "https://api.linkedin.com/rest";

type Paged<T> = { elements: T[]; metadata?: { nextPageToken?: string } };
type LiDate = { year: number; month: number; day: number };

const idFromUrn = (urn: string) => urn.slice(urn.lastIndexOf(":") + 1);
const liDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `(year:${y},month:${m},day:${d})`;
};
const isoFromLi = (d: LiDate) =>
  `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;

type LinkedInCreative = { id: string; campaign: string; name?: string; intendedStatus?: string; content?: { reference?: string }; createdAt?: number };
type LinkedInCampaign = { id: number | string; name: string; status: string; runSchedule?: { start?: number }; changeAuditStamps?: { created?: { time?: number } } };

/** The sponsored post on LinkedIn, and the creative in Campaign Manager. */
export function creativePreview(cr: LinkedInCreative, accountId: string, campaignId: string): AdPreview | undefined {
  const links: AdPreview["links"] = [];
  const ref = cr.content?.reference;
  if (ref && /^urn:li:(share|ugcPost):\d+$/.test(ref)) links.push({ kind: "linkedin", url: `https://www.linkedin.com/feed/update/${ref}` });
  if (/^\d+$/.test(accountId) && /^\d+$/.test(campaignId)) {
    links.push({ kind: "manage", url: `https://www.linkedin.com/campaignmanager/accounts/${accountId}/campaigns/${campaignId}/creatives` });
  }
  return links.length ? { thumbnailUrl: null, links } : undefined;
}

export function createLinkedInConnector(config: LinkedInConfig): AdPlatformConnector {
  const f = config.fetch ?? fetch;
  const version = config.apiVersion ?? "202610";
  const headers = (token: string) => ({
    Authorization: `Bearer ${token}`,
    "LinkedIn-Version": version,
    "X-Restli-Protocol-Version": "2.0.0",
  });
  const get = <T>(token: string, path: string) =>
    requestJson<T>(f, "linkedin", `${API}${path}`, { headers: headers(token) });

  async function getAll<T>(token: string, path: string): Promise<T[]> {
    const out: T[] = [];
    let pageToken: string | undefined;
    for (let i = 0; i < 50; i++) {
      const sep = path.includes("?") ? "&" : "?";
      const page = await get<Paged<T>>(token, `${path}${sep}pageSize=100${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`);
      out.push(...page.elements);
      pageToken = page.metadata?.nextPageToken;
      if (!pageToken) break;
    }
    return out;
  }

  async function fetchCampaigns(ctx: ConnectionContext): Promise<CampaignInfo[]> {
    const [campaigns, creatives] = await Promise.all([
      getAll<LinkedInCampaign>(ctx.accessToken, `/adAccounts/${ctx.accountId}/adCampaigns?q=search`),
      getAll<LinkedInCreative>(ctx.accessToken, `/adAccounts/${ctx.accountId}/creatives?q=criteria`),
    ]);
    return campaigns.map((c) => {
      const id = String(c.id);
      return {
        id,
        name: c.name,
        status: c.status,
        startedAt: isoDate(c.runSchedule?.start ?? c.changeAuditStamps?.created?.time),
        creatives: creatives
          .filter((cr) => idFromUrn(cr.campaign) === id)
          .map((cr) => ({ id: idFromUrn(cr.id), name: cr.name ?? null, preview: creativePreview(cr, ctx.accountId, id), status: cr.intendedStatus ?? null, startedAt: isoDate(cr.createdAt) })),
      };
    });
  }

  return {
    platform: "linkedin",
    scopes: LINKEDIN_SCOPES,

    authorizationUrl({ redirectUri, state }) {
      const p = new URLSearchParams({
        response_type: "code",
        client_id: config.clientId,
        redirect_uri: redirectUri,
        state,
        scope: LINKEDIN_SCOPES.join(" "),
      });
      return `https://www.linkedin.com/oauth/v2/authorization?${p}`;
    },

    exchangeCode({ code, redirectUri }) {
      return tokenRequest(f, "linkedin", "https://www.linkedin.com/oauth/v2/accessToken", {
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
        client_id: config.clientId,
        client_secret: config.clientSecret,
      });
    },

    refresh(refreshToken) {
      return tokenRequest(f, "linkedin", "https://www.linkedin.com/oauth/v2/accessToken", {
        grant_type: "refresh_token",
        refresh_token: refreshToken,
        client_id: config.clientId,
        client_secret: config.clientSecret,
      });
    },

    async listAccounts(accessToken): Promise<AdAccount[]> {
      const accounts = await getAll<{ id: number; name: string; currency?: string }>(accessToken, "/adAccounts?q=search");
      return accounts.map((a) => ({ id: String(a.id), name: a.name, currency: a.currency ?? null }));
    },

    fetchCampaigns,

    async fetchDailyInsights(ctx, range: DateRange): Promise<DailyInsight[]> {
      const account = `urn%3Ali%3AsponsoredAccount%3A${ctx.accountId}`;
      const fields = "pivotValues,dateRange,costInLocalCurrency,impressions,clicks,landingPageClicks,videoViews,externalWebsiteConversions";
      const path =
        `/adAnalytics?q=statistics&pivots=List(CAMPAIGN,CREATIVE)&timeGranularity=DAILY` +
        `&dateRange=(start:${liDate(range.from)},end:${liDate(range.to)})` +
        `&accounts=List(${account})&fields=${fields}`;
      const [stats, campaigns, accountInfo] = await Promise.all([
        get<{
          elements: {
            pivotValues: string[];
            dateRange: { start: LiDate };
            costInLocalCurrency?: string;
            impressions?: number;
            clicks?: number;
            landingPageClicks?: number;
            videoViews?: number;
            externalWebsiteConversions?: number;
          }[];
        }>(ctx.accessToken, path),
        fetchCampaigns(ctx),
        get<{ currency?: string }>(ctx.accessToken, `/adAccounts/${ctx.accountId}`),
      ]);
      const campaignById = new Map(campaigns.map((c) => [c.id, c]));
      const creativeName = new Map(campaigns.flatMap((c) => c.creatives.map((cr) => [cr.id, cr.name] as const)));
      const currency = accountInfo.currency ?? "USD";

      return stats.elements.map((e) => {
        const campaignUrn = e.pivotValues.find((v) => v.includes("sponsoredCampaign")) ?? "";
        const creativeUrn = e.pivotValues.find((v) => v.includes("sponsoredCreative"));
        const campaignId = idFromUrn(campaignUrn);
        const creativeId = creativeUrn ? idFromUrn(creativeUrn) : null;
        return {
          platform: "linkedin",
          date: isoFromLi(e.dateRange.start),
          campaignId,
          campaignName: campaignById.get(campaignId)?.name ?? campaignId,
          creativeId,
          creativeName: creativeId ? (creativeName.get(creativeId) ?? null) : null,
          spend: num(e.costInLocalCurrency),
          currency,
          impressions: num(e.impressions),
          clicks: num(e.clicks),
          outboundClicks: num(e.landingPageClicks), // requested in every report; missing means 0
          videoViews: num(e.videoViews),
          conversions: num(e.externalWebsiteConversions),
        } satisfies DailyInsight;
      });
    },
  };
}
