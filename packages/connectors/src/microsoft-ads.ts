import { inflateRawSync } from "node:zlib";
import type { DailyInsight, DateRange } from "@tuego/core";
import { num, requestJson, tokenRequest } from "./http";
import { ConnectorError, earliest, type AdAccount, type AdPlatformConnector, type CampaignInfo, type ConnectionContext, type FetchLike } from "./types";
import { mergeUtm, utmFrom } from "./utm";

// Microsoft Advertising API v13 over REST (JSON). Read-only: users, accounts, campaigns, ad groups, ads, and a daily
// ad performance report. Needs an Azure app (client ID and secret, Microsoft identity platform) and a developer
// token from the Microsoft Advertising developer portal. Each call carries the signed-in user's token and the
// developer token; campaign and report calls also name the customer and the account.

export interface MicrosoftAdsConfig {
  clientId: string;
  clientSecret: string;
  developerToken: string;
  /** Microsoft identity tenant. "common" lets work, school and personal Microsoft accounts sign in. */
  tenant?: string;
  /** How long to wait for a report before giving up, in ms. */
  reportTimeoutMs?: number;
  /** Delay between report polls, in ms. */
  pollIntervalMs?: number;
  fetch?: FetchLike;
}

export const MICROSOFT_ADS_SCOPES = ["https://ads.microsoft.com/msads.manage", "offline_access"] as const;

const CUSTOMER = "https://clientcenter.api.bingads.microsoft.com/CustomerManagement/v13";
const CAMPAIGN = "https://campaign.api.bingads.microsoft.com/CampaignManagement/v13";
const REPORTING = "https://reporting.api.bingads.microsoft.com/Reporting/v13";

/** Campaign types read in addition to the default (Search). Each is asked for separately; a refused type is skipped. */
const EXTRA_CAMPAIGN_TYPES = ["Audience", "Shopping", "DynamicSearchAds", "PerformanceMax"];
const AD_TYPES = ["ResponsiveSearch", "ExpandedText", "Text", "ResponsiveAd", "DynamicSearch", "Image", "Product", "AppInstall"];

type MsCampaign = { Id: number | string; Name: string; Status?: string; FinalUrlSuffix?: string | null; TrackingUrlTemplate?: string | null };
type MsDate = { Day?: number; Month?: number; Year?: number } | null;
type MsAdGroup = { Id: number | string; Status?: string; FinalUrlSuffix?: string | null; TrackingUrlTemplate?: string | null; StartDate?: MsDate; EndDate?: MsDate };

/** A Microsoft {Day, Month, Year} date as ISO midnight UTC. */
export function msDate(d: MsDate | undefined): string | null {
  if (!d?.Year || !d.Month || !d.Day) return null;
  return new Date(Date.UTC(d.Year, d.Month - 1, d.Day)).toISOString();
}
type MsAd = {
  Id: number | string;
  Type?: string;
  Status?: string;
  FinalUrls?: (string | { Url?: string })[] | null;
  FinalUrlSuffix?: string | null;
  TrackingUrlTemplate?: string | null;
  Title?: string | null;
  TitlePart1?: string | null;
  Headlines?: { Asset?: { Text?: string } }[] | null;
};

/** Microsoft's statuses in the tracker's terms: ACTIVE, PAUSED or REMOVED (anything else is kept as given). */
export function msStatus(status?: string | null): string | null {
  if (!status) return null;
  const s = status.toLowerCase();
  if (s === "active") return "ACTIVE";
  if (s === "paused" || s === "budgetpaused" || s === "budgetandmanualpaused") return "PAUSED";
  if (s === "deleted") return "REMOVED";
  return status.toUpperCase();
}

const urlsOf = (a: MsAd) => (a.FinalUrls ?? []).map((u) => (typeof u === "string" ? u : u?.Url)).filter((u): u is string => !!u);
const adName = (a: MsAd) => a.Headlines?.[0]?.Asset?.Text || a.Title || a.TitlePart1 || (a.Type ? `${a.Type} ad` : null);

// ---------- Report file: a ZIP holding one CSV ----------

/** The first file in a ZIP archive (stored or deflated), read through the central directory. */
export function unzipFirst(zip: Uint8Array): Buffer {
  const b = Buffer.from(zip);
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65_557); i--) {
    if (b.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("Report is not a ZIP file");
  const cd = b.readUInt32LE(eocd + 16);
  if (b.readUInt32LE(cd) !== 0x02014b50) throw new Error("Report ZIP has no central directory");
  const method = b.readUInt16LE(cd + 10);
  const size = b.readUInt32LE(cd + 20);
  const local = b.readUInt32LE(cd + 42);
  const start = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28);
  const data = b.subarray(start, start + size);
  if (method === 0) return Buffer.from(data);
  if (method === 8) return inflateRawSync(data);
  throw new Error(`Report ZIP uses unsupported compression ${method}`);
}

/** Rows of a CSV with a header line, as objects keyed by column name. Handles quotes and a UTF-8 BOM. */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const s = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((v) => v !== "")) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((v) => v !== "")) rows.push(row);
  const [head, ...body] = rows;
  if (!head) return [];
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? "").trim()])));
}

const amount = (v?: string) => num((v ?? "").replace(/[,%\s]/g, ""));

export function createMicrosoftAdsConnector(config: MicrosoftAdsConfig): AdPlatformConnector {
  const f = config.fetch ?? fetch;
  const tenant = config.tenant ?? "common";
  const tokenUrl = `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`;
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  const headers = (token: string, ids?: { customerId: string; accountId: string }): Record<string, string> => ({
    Authorization: `Bearer ${token}`,
    DeveloperToken: config.developerToken,
    "Content-Type": "application/json",
    ...(ids ? { CustomerId: ids.customerId, CustomerAccountId: ids.accountId } : {}),
  });
  const post = <T>(url: string, token: string, body: unknown, ids?: { customerId: string; accountId: string }) =>
    requestJson<T>(f, "microsoft_ads", url, { method: "POST", headers: headers(token, ids), body: JSON.stringify(body) });

  /** Every account the signed-in user can reach, with the customer it belongs to. */
  async function accounts(token: string): Promise<(AdAccount & { customerId: string })[]> {
    const user = await post<{ User?: { CustomerId?: number | string }; CustomerRoles?: { CustomerId?: number | string }[] }>(`${CUSTOMER}/User/Query`, token, {});
    const customers = [...new Set([...(user.CustomerRoles ?? []).map((r) => r.CustomerId), user.User?.CustomerId].filter((c) => c != null).map(String))];
    const out: (AdAccount & { customerId: string })[] = [];
    for (const customerId of customers) {
      const res = await post<{ AccountsInfo?: { Id: number | string; Name?: string; Number?: string }[] }>(`${CUSTOMER}/AccountsInfo/Query`, token, { CustomerId: customerId });
      for (const a of res.AccountsInfo ?? []) {
        if (!out.some((o) => o.id === String(a.Id))) out.push({ id: String(a.Id), name: a.Name || a.Number || String(a.Id), customerId });
      }
    }
    return out;
  }

  // The customer behind an account, looked up once per account.
  const customerOf = new Map<string, string>();
  async function ids(ctx: ConnectionContext) {
    const accountId = ctx.accountId.replace(/\D/g, "");
    let customerId = customerOf.get(accountId);
    if (!customerId) {
      const found = (await accounts(ctx.accessToken)).find((a) => a.id === accountId);
      if (!found) throw new ConnectorError(`Microsoft Advertising account ${accountId} is not available to the signed-in user`, "microsoft_ads");
      customerId = found.customerId;
      customerOf.set(accountId, customerId);
    }
    return { customerId, accountId };
  }

  async function fetchCampaigns(ctx: ConnectionContext): Promise<CampaignInfo[]> {
    const who = await ids(ctx);
    const campaigns = new Map<string, MsCampaign>();
    const base = await post<{ Campaigns?: MsCampaign[] }>(`${CAMPAIGN}/Campaigns/QueryByAccountId`, ctx.accessToken, { AccountId: who.accountId }, who);
    for (const c of base.Campaigns ?? []) campaigns.set(String(c.Id), c);
    for (const type of EXTRA_CAMPAIGN_TYPES) {
      try {
        const more = await post<{ Campaigns?: MsCampaign[] }>(`${CAMPAIGN}/Campaigns/QueryByAccountId`, ctx.accessToken, { AccountId: who.accountId, CampaignType: type }, who);
        for (const c of more.Campaigns ?? []) campaigns.set(String(c.Id), c);
      } catch {
        // A type the account doesn't use or the API refuses: the others still sync.
      }
    }

    let adTypes = AD_TYPES;
    const adsOf = async (adGroupId: string) => {
      try {
        return (await post<{ Ads?: MsAd[] }>(`${CAMPAIGN}/Ads/QueryByAdGroupId`, ctx.accessToken, { AdGroupId: adGroupId, AdTypes: adTypes }, who)).Ads ?? [];
      } catch (e) {
        if (adTypes.length <= 2) throw e;
        adTypes = ["ResponsiveSearch", "ResponsiveAd"];
        return (await post<{ Ads?: MsAd[] }>(`${CAMPAIGN}/Ads/QueryByAdGroupId`, ctx.accessToken, { AdGroupId: adGroupId, AdTypes: adTypes }, who)).Ads ?? [];
      }
    };

    const out: CampaignInfo[] = [];
    for (const c of campaigns.values()) {
      const campaignStatus = msStatus(c.Status);
      if (campaignStatus === "REMOVED") continue;
      let groups: MsAdGroup[] = [];
      try {
        groups = (await post<{ AdGroups?: MsAdGroup[] }>(`${CAMPAIGN}/AdGroups/QueryByCampaignId`, ctx.accessToken, { CampaignId: String(c.Id) }, who)).AdGroups ?? [];
      } catch {
        // Campaign types without ad groups (such as Performance Max) still report spend by campaign.
      }
      const creatives: CampaignInfo["creatives"] = [];
      const groupStarts: (string | null)[] = [];
      const tagsSeen = [utmFrom(c.FinalUrlSuffix, c.TrackingUrlTemplate)];
      for (const g of groups) {
        const groupStatus = msStatus(g.Status);
        if (groupStatus === "REMOVED") continue;
        const groupStart = msDate(g.StartDate);
        // An ad group's end date is its last day of delivery: the day after, its ads have stopped.
        const groupEnd = msDate(g.EndDate);
        const groupEnded = !!groupEnd && Date.parse(groupEnd) + 86_400_000 <= Date.now();
        groupStarts.push(groupStart);
        for (const a of await adsOf(String(g.Id))) {
          const own = msStatus(a.Status);
          if (own === "REMOVED") continue;
          const tags = utmFrom(...urlsOf(a), a.FinalUrlSuffix, a.TrackingUrlTemplate, g.FinalUrlSuffix, g.TrackingUrlTemplate, c.FinalUrlSuffix, c.TrackingUrlTemplate);
          tagsSeen.push(tags);
          creatives.push({
            id: String(a.Id),
            name: adName(a),
            utmContent: tags.content,
            preview: {
              thumbnailUrl: null,
              links: [{ kind: "manage", url: `https://ui.ads.microsoft.com/campaign/vnext/ads?aid=${who.accountId}&cid=${who.customerId}&campaignId=${c.Id}&adGroupId=${g.Id}` }],
            },
            // An ad in a paused ad group or a paused campaign doesn't run either.
            status: own !== "ACTIVE" ? own : groupStatus === "PAUSED" || campaignStatus === "PAUSED" ? "PAUSED" : groupEnded ? "COMPLETED" : own,
            // Microsoft gives no date per ad: the ad group's start date is when the ad could first run.
            startedAt: groupStart,
          });
        }
      }
      out.push({ id: String(c.Id), name: c.Name, status: campaignStatus ?? "UNKNOWN", utmCampaigns: mergeUtm(...tagsSeen).campaign, startedAt: earliest(...groupStarts), creatives });
    }
    return out;
  }

  async function fetchDailyInsights(ctx: ConnectionContext, range: DateRange): Promise<DailyInsight[]> {
    const who = await ids(ctx);
    const day = (d: string) => {
      const [Year, Month, Day] = d.split("-").map(Number);
      return { Day, Month, Year };
    };
    const submitted = await post<{ ReportRequestId?: string }>(`${REPORTING}/GenerateReport/Submit`, ctx.accessToken, {
      ReportRequest: {
        Type: "AdPerformanceReportRequest",
        ReportName: "tracker-daily-ads",
        Format: "Csv",
        FormatVersion: "2.0",
        ExcludeReportHeader: true,
        ExcludeReportFooter: true,
        ExcludeColumnHeaders: false,
        ReturnOnlyCompleteData: false,
        Aggregation: "Daily",
        Columns: ["TimePeriod", "CampaignId", "CampaignName", "AdId", "AdTitle", "CurrencyCode", "Spend", "Impressions", "Clicks", "ConversionsQualified"],
        Scope: { AccountIds: [Number(who.accountId)] },
        Time: { CustomDateRangeStart: day(range.from), CustomDateRangeEnd: day(range.to) },
      },
    }, who);
    if (!submitted.ReportRequestId) throw new ConnectorError("Microsoft Advertising did not accept the report request", "microsoft_ads");

    const deadline = Date.now() + (config.reportTimeoutMs ?? 180_000);
    let downloadUrl: string | null | undefined;
    for (;;) {
      const poll = await post<{ ReportRequestStatus?: { Status?: string; ReportDownloadUrl?: string | null } }>(
        `${REPORTING}/GenerateReport/Poll`, ctx.accessToken, { ReportRequestId: submitted.ReportRequestId }, who,
      );
      const status = poll.ReportRequestStatus?.Status;
      if (status === "Success") { downloadUrl = poll.ReportRequestStatus?.ReportDownloadUrl; break; }
      if (status !== "Pending") throw new ConnectorError(`Microsoft Advertising report failed (${status ?? "no status"})`, "microsoft_ads");
      if (Date.now() > deadline) throw new ConnectorError("Microsoft Advertising report took too long; the next sync will try again", "microsoft_ads");
      await sleep(config.pollIntervalMs ?? 3000);
    }
    // No download link means the range has no data.
    if (!downloadUrl) return [];

    const res = await f(downloadUrl);
    if (!res.ok) throw new ConnectorError(`Microsoft Advertising report download failed (${res.status})`, "microsoft_ads", res.status);
    const rows = parseCsv(unzipFirst(new Uint8Array(await res.arrayBuffer())).toString("utf8"));
    return rows
      .filter((r) => /^\d{4}-\d{2}-\d{2}/.test(r.TimePeriod ?? "") && r.CampaignId)
      .map((r) => ({
        platform: "microsoft_ads" as const,
        date: r.TimePeriod!.slice(0, 10),
        campaignId: r.CampaignId!,
        campaignName: r.CampaignName ?? "",
        creativeId: r.AdId ?? "",
        creativeName: r.AdTitle || null,
        spend: amount(r.Spend),
        currency: r.CurrencyCode || "USD",
        impressions: amount(r.Impressions),
        clicks: amount(r.Clicks),
        outboundClicks: amount(r.Clicks), // a Microsoft Advertising click goes to the ad's landing page
        videoViews: 0,
        conversions: amount(r.ConversionsQualified),
      }));
  }

  return {
    platform: "microsoft_ads",
    scopes: MICROSOFT_ADS_SCOPES,

    authorizationUrl({ redirectUri, state }) {
      const p = new URLSearchParams({
        client_id: config.clientId,
        response_type: "code",
        redirect_uri: redirectUri,
        response_mode: "query",
        scope: MICROSOFT_ADS_SCOPES.join(" "),
        state,
        prompt: "select_account",
      });
      return `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/authorize?${p}`;
    },

    exchangeCode({ code, redirectUri }) {
      return tokenRequest(f, "microsoft_ads", tokenUrl, {
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
        client_id: config.clientId,
        client_secret: config.clientSecret,
        scope: MICROSOFT_ADS_SCOPES.join(" "),
      });
    },

    refresh(refreshToken) {
      return tokenRequest(f, "microsoft_ads", tokenUrl, {
        grant_type: "refresh_token",
        refresh_token: refreshToken,
        client_id: config.clientId,
        client_secret: config.clientSecret,
        scope: MICROSOFT_ADS_SCOPES.join(" "),
      });
    },

    async listAccounts(accessToken) {
      return (await accounts(accessToken)).map(({ id, name }) => ({ id, name }));
    },

    fetchCampaigns,
    fetchDailyInsights,
  };
}
