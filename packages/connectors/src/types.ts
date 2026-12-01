import type { AdPreview, DailyInsight, DateRange, Platform } from "@tuego/core";

export type FetchLike = typeof fetch;

export interface TokenSet {
  accessToken: string;
  refreshToken?: string | null;
  /** ISO timestamp. */
  expiresAt?: string | null;
  refreshTokenExpiresAt?: string | null;
  scope?: string | null;
}

export interface AdAccount {
  id: string;
  name: string;
  currency?: string | null;
}

export interface CampaignInfo {
  id: string;
  name: string;
  status: string;
  /** utm_campaign values read from the campaign's ads (landing URLs, URL suffixes). Undefined when the platform does not expose them. */
  utmCampaigns?: string[];
  creatives: {
    id: string;
    name: string | null;
    /** utm_content values read from the ad's landing URL. */
    utmContent?: string[];
    /** Thumbnail and links to see the ad itself. Undefined when the platform gave none. */
    preview?: AdPreview;
    /** The ad's own status on the platform (ACTIVE, PAUSED, ARCHIVED, …), as opposed to its campaign's. */
    status?: string | null;
  }[];
}

/** What a connector needs to read one ad account. */
export interface ConnectionContext {
  accessToken: string;
  accountId: string;
}

/** The common interface every ad platform implements. */
export interface AdPlatformConnector {
  readonly platform: Platform;
  readonly scopes: readonly string[];

  /** The URL to send a user to for consent. */
  authorizationUrl(params: { redirectUri: string; state: string }): string;
  exchangeCode(params: { code: string; redirectUri: string }): Promise<TokenSet>;
  refresh(refreshToken: string): Promise<TokenSet>;
  listAccounts(accessToken: string): Promise<AdAccount[]>;

  fetchCampaigns(ctx: ConnectionContext): Promise<CampaignInfo[]>;
  /** Spend, impressions, clicks and conversions by day, campaign and creative. */
  fetchDailyInsights(ctx: ConnectionContext, range: DateRange): Promise<DailyInsight[]>;
}

export class ConnectorError extends Error {
  constructor(
    message: string,
    readonly platform: Platform | "ga4",
    readonly status?: number,
    readonly body?: string,
  ) {
    super(message);
    this.name = "ConnectorError";
  }
}
