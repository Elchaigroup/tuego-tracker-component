import type { Platform } from "@tuego/core";
import { ConnectorError, type FetchLike, type TokenSet } from "./types";

/** Wait before retrying a request whose connection failed. */
export const RETRY_MS = 2_000;

export async function requestJson<T>(
  fetchImpl: FetchLike,
  platform: Platform | "ga4",
  url: string,
  init: RequestInit = {},
): Promise<T> {
  let res: Response;
  try {
    res = await fetchImpl(url, init);
  } catch {
    // A dropped connection or DNS blip ("fetch failed"): one more try after a moment before it counts as a failure.
    await new Promise((r) => setTimeout(r, RETRY_MS));
    res = await fetchImpl(url, init);
  }
  const text = await res.text();
  if (!res.ok) {
    throw new ConnectorError(`${platform} API ${res.status} for ${redact(url)}`, platform, res.status, text.slice(0, 2000));
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new ConnectorError(`${platform} API returned non-JSON for ${redact(url)}`, platform, res.status, text.slice(0, 500));
  }
}

/** POST an application/x-www-form-urlencoded OAuth token request and map the response. */
export async function tokenRequest(
  fetchImpl: FetchLike,
  platform: Platform,
  url: string,
  form: Record<string, string>,
): Promise<TokenSet> {
  const data = await requestJson<{
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
    refresh_token_expires_in?: number;
    scope?: string;
  }>(fetchImpl, platform, url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(form).toString(),
  });
  const now = Date.now();
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? null,
    expiresAt: data.expires_in ? new Date(now + data.expires_in * 1000).toISOString() : null,
    refreshTokenExpiresAt: data.refresh_token_expires_in
      ? new Date(now + data.refresh_token_expires_in * 1000).toISOString()
      : null,
    scope: data.scope ?? null,
  };
}

function redact(url: string): string {
  return url.replace(/(access_token|client_secret)=[^&]+/g, "$1=***");
}

export const num = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};
