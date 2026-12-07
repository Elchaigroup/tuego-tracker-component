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
  /** When the campaign started or was created on the platform (ISO), when the platform gives it. */
  startedAt?: string | null;
  creatives: {
    id: string;
    name: string | null;
    /** utm_content values read from the ad's landing URL. */
    utmContent?: string[];
    /** Thumbnail and links to see the ad itself. Undefined when the platform gave none. */
    preview?: AdPreview;
    /** The ad's own status on the platform (ACTIVE, PAUSED, ARCHIVED, …), as opposed to its campaign's. */
    status?: string | null;
    /** When the ad was published or created on the platform (ISO), when the platform gives it. */
    startedAt?: string | null;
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

/**
 * A platform date as ISO: epoch milliseconds (LinkedIn), "YYYY-MM-DD HH:MM:SS" in UTC (TikTok, Google), or an ISO
 * string with an offset (Meta). Null when missing or unreadable.
 */
export function isoDate(v: number | string | null | undefined): string | null {
  if (v == null || v === "") return null;
  let d: Date;
  if (typeof v === "number") d = new Date(v);
  else if (/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2}(:\d{2})?)?$/.test(v)) d = new Date(`${v.replace(" ", "T")}${v.length > 10 ? "" : "T00:00:00"}Z`);
  else d = new Date(v.replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** The earliest of several ISO dates, or null. */
export function earliest(...dates: (string | null | undefined)[]): string | null {
  const ok = dates.filter((d): d is string => !!d).sort();
  return ok[0] ?? null;
}
