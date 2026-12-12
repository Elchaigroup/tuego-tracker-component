import { PLATFORMS, type Platform } from "@tuego/core";
import { getDb } from "@/db/client";
import { BRANDS, includesReportSource, type BrandId } from "@/lib/brands";
import { env } from "@/lib/env";
import { listConnections } from "./connections";

export type AlertKind = "reconnect" | "expiring" | "choose_account" | "failing";

export interface ConnectionAlert {
  brandId: BrandId;
  brandName: string;
  platform: Platform;
  kind: AlertKind;
  /** The platform's own error, for the hover text. */
  detail?: string;
  /** When the login stops working, for "expiring". */
  expiresAt?: string;
}

/**
 * True for an error that only signing in again fixes: an expired or revoked login, a refused token renewal, or missing
 * permission. Network hiccups and platform outages are not: the next run usually succeeds on its own.
 */
export function needsReconnect(error: string | null | undefined): boolean {
  if (!error) return false;
  return /token|oauth|unauthori[sz]ed|invalid_grant|AADSTS|revoked|expired|reconnect|permission|not available to the signed-in user|API (400|401|403) for https:\/\/(login\.microsoftonline\.com|oauth2\.googleapis\.com|www\.linkedin\.com\/oauth)|error (40100|40101|40102|40104|40105)|code":\s*190/i.test(error);
}

const WARN_DAYS = 7;

/** What needs someone's attention in one brand's ad connections, most urgent first. */
export function alertsFor(
  brandId: BrandId,
  brandName: string,
  connections: Awaited<ReturnType<typeof listConnections>>,
  now = Date.now(),
): ConnectionAlert[] {
  const out: ConnectionAlert[] = [];
  for (const platform of PLATFORMS) {
    if (!env.platformEnabled(platform) || !includesReportSource(brandId, platform)) continue;
    const c = connections.find((x) => x.platform === platform);
    if (!c?.accessTokenEnc) continue;
    const base = { brandId, brandName, platform };
    if (c.lastError && needsReconnect(c.lastError)) {
      out.push({ ...base, kind: "reconnect", detail: c.lastError.slice(0, 300) });
      continue;
    }
    if (!c.accountId) {
      out.push({ ...base, kind: "choose_account" });
      continue;
    }
    // The login itself ends: the refresh token's end, or the access token's when there is nothing to renew it with
    // (Meta renews its own token, so it never gets here).
    const ends = c.refreshTokenEnc ? c.refreshTokenExpiresAt : platform === "meta" ? null : c.tokenExpiresAt;
    const endsAt = ends ? Date.parse(ends) : NaN;
    if (Number.isFinite(endsAt) && endsAt - now < WARN_DAYS * 86_400_000) {
      out.push({ ...base, kind: endsAt <= now ? "reconnect" : "expiring", expiresAt: ends! });
      continue;
    }
    if (c.lastError) out.push({ ...base, kind: "failing", detail: c.lastError.slice(0, 300) });
  }
  const order: AlertKind[] = ["reconnect", "choose_account", "expiring", "failing"];
  return out.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
}

/** Connection problems in every brand of this tracker, so one seen from another brand isn't missed. */
export async function connectionAlerts(): Promise<ConnectionAlert[]> {
  const all = await Promise.all(BRANDS.map(async (b) => alertsFor(b.id, b.name, await listConnections(getDb(b.id)))));
  return all.flat();
}
