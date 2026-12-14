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
    // The platform's own reason (Meta and Google send error.message), so a problem on its side reads as one.
    const reason = platformReason(text);
    throw new ConnectorError(`${platform} API ${res.status}${reason ? `: ${reason}` : ""} for ${redact(url)}`, platform, res.status, text.slice(0, 2000));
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

/** error.message from a JSON error body (also inside a one-item array, as Google sends it), shortened. */
export function platformReason(body: string): string | null {
  try {
    const j = JSON.parse(body) as { error?: { message?: unknown } } | { error?: { message?: unknown } }[];
    const msg = (Array.isArray(j) ? j[0]?.error?.message : j.error?.message) ?? null;
    return typeof msg === "string" && msg ? msg.replace(/\s+/g, " ").slice(0, 160) : null;
  } catch {
    return null;
  }
}

/** True for an error the platform says is on its side and passing (Meta code 2 / "temporarily unavailable", HTTP 5xx). */
export function isPlatformOutage(err: unknown): boolean {
  if (!(err instanceof ConnectorError)) return false;
  if ((err.status ?? 0) >= 500) return true;
  return /temporarily unavailable|intermittent error|"code":\s*2\b|"is_transient":\s*true/i.test(err.body ?? "");
}
