import { eq } from "drizzle-orm";
import {
  createGoogleAdsConnector,
  createLinkedInConnector,
  createMetaConnector,
  createMicrosoftAdsConnector,
  createTikTokConnector,
  type AdAccount,
  type AdPlatformConnector,
  type TokenSet,
} from "@tuego/connectors";
import type { Platform } from "@tuego/core";
import type { Db } from "@/db/client";
import { auditLog, platformConnections } from "@/db/schema";
import { brandEnv, DEFAULT_BRAND, type BrandId } from "@/lib/brands";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { env } from "@/lib/env";

export type ConnectionRecord = typeof platformConnections.$inferSelect;
export type ConnectorFactory = (platform: Platform) => AdPlatformConnector | null;

/** Builds a connector from environment credentials, or null when they are missing. */
export const connectorFromEnv = (platform: Platform, brand: BrandId = DEFAULT_BRAND): AdPlatformConnector | null => {
  const e = process.env;
  switch (platform) {
    case "linkedin":
      if (!e.LINKEDIN_CLIENT_ID || !e.LINKEDIN_CLIENT_SECRET) return null;
      return createLinkedInConnector({ clientId: e.LINKEDIN_CLIENT_ID, clientSecret: e.LINKEDIN_CLIENT_SECRET, apiVersion: e.LINKEDIN_API_VERSION || undefined });
    case "google_ads":
      if (!e.GOOGLE_ADS_CLIENT_ID || !e.GOOGLE_ADS_CLIENT_SECRET) return null;
      return createGoogleAdsConnector({
        clientId: e.GOOGLE_ADS_CLIENT_ID,
        clientSecret: e.GOOGLE_ADS_CLIENT_SECRET,
        developerToken: e.GOOGLE_ADS_DEVELOPER_TOKEN || null,
        loginCustomerId: e.GOOGLE_ADS_LOGIN_CUSTOMER_ID || null,
        apiVersion: e.GOOGLE_ADS_API_VERSION || undefined,
      });
    case "meta":
      if (!e.META_APP_ID || !e.META_APP_SECRET) return null;
      return createMetaConnector({ appId: e.META_APP_ID, appSecret: e.META_APP_SECRET, apiVersion: e.META_API_VERSION || undefined, trackWebsiteRegistrations: brand === "cav" });
    case "microsoft_ads":
      if (!e.MICROSOFT_ADS_CLIENT_ID || !e.MICROSOFT_ADS_CLIENT_SECRET || !e.MICROSOFT_ADS_DEVELOPER_TOKEN) return null;
      return createMicrosoftAdsConnector({
        clientId: e.MICROSOFT_ADS_CLIENT_ID,
        clientSecret: e.MICROSOFT_ADS_CLIENT_SECRET,
        developerToken: e.MICROSOFT_ADS_DEVELOPER_TOKEN,
        tenant: e.MICROSOFT_ADS_TENANT || undefined,
      });
    case "tiktok":
      if (!e.TIKTOK_APP_ID || !e.TIKTOK_APP_SECRET) return null;
      return createTikTokConnector({ appId: e.TIKTOK_APP_ID, appSecret: e.TIKTOK_APP_SECRET });
  }
};

export async function getConnection(db: Db, platform: Platform): Promise<ConnectionRecord | null> {
  const [c] = await db.select().from(platformConnections).where(eq(platformConnections.platform, platform)).limit(1);
  return c ?? null;
}

export async function listConnections(db: Db): Promise<ConnectionRecord[]> {
  return db.select().from(platformConnections);
}

/** Save tokens after an OAuth callback. Picks the account when there is exactly one (or the env pins one). */
export async function saveConnection(
  db: Db,
  platform: Platform,
  tokens: TokenSet,
  accounts: AdAccount[],
  actor: string,
  brand: BrandId = DEFAULT_BRAND,
): Promise<ConnectionRecord> {
  // Accept IDs as written in the platform UI, e.g. Google's 982-721-2174. Each brand pins its own (CAV_GOOGLE_ADS_AD_ACCOUNT_ID).
  const pinned = brandEnv(brand, `${platform.toUpperCase()}_AD_ACCOUNT_ID`).replace(/[\s-]/g, "").replace(/^act_/, "");
  const chosen = (pinned && accounts.find((a) => a.id === pinned)) || (accounts.length === 1 ? accounts[0] : undefined);
  const now = new Date().toISOString();
  const values = {
    platform,
    accessTokenEnc: encryptSecret(tokens.accessToken),
    refreshTokenEnc: tokens.refreshToken ? encryptSecret(tokens.refreshToken) : null,
    tokenExpiresAt: tokens.expiresAt ?? null,
    refreshTokenExpiresAt: tokens.refreshTokenExpiresAt ?? null,
    scope: tokens.scope ?? null,
    availableAccounts: accounts,
    accountId: chosen?.id ?? (pinned || null),
    accountName: chosen?.name ?? null,
    currency: chosen?.currency ?? null,
    connectedBy: actor,
    connectedAt: now,
    lastError: null,
    updatedAt: now,
  };
  const [row] = await db
    .insert(platformConnections)
    .values(values)
    .onConflictDoUpdate({ target: platformConnections.platform, set: values })
    .returning();
  await db.insert(auditLog).values({ actor, entity: "connection", entityId: platform, field: "connected", fromValue: null, toValue: values.accountId });
  return row!;
}

export async function chooseAccount(db: Db, platform: Platform, accountId: string, actor: string) {
  const c = await getConnection(db, platform);
  const account = c?.availableAccounts?.find((a) => a.id === accountId);
  if (!c || !account) throw new Error("Unknown ad account");
  await db
    .update(platformConnections)
    .set({ accountId: account.id, accountName: account.name, currency: account.currency ?? null, updatedAt: new Date().toISOString() })
    .where(eq(platformConnections.platform, platform));
  await db.insert(auditLog).values({ actor, entity: "connection", entityId: platform, field: "account_id", fromValue: c.accountId, toValue: account.id });
}

export async function disconnect(db: Db, platform: Platform, actor: string) {
  await db.delete(platformConnections).where(eq(platformConnections.platform, platform));
  await db.insert(auditLog).values({ actor, entity: "connection", entityId: platform, field: "disconnected", fromValue: null, toValue: null });
}

/** A valid access token, refreshed and re-saved when it expires within five minutes. */
export async function freshAccessToken(db: Db, connector: AdPlatformConnector, c: ConnectionRecord): Promise<string> {
  if (!c.accessTokenEnc) throw new Error("Not connected");
  const access = decryptSecret(c.accessTokenEnc);
  const expires = c.tokenExpiresAt ? Date.parse(c.tokenExpiresAt) : Infinity;
  if (expires - Date.now() > 5 * 60_000) return access;
  // Meta has no refresh token: its long-lived token is exchanged for a new one instead.
  const refreshWith = c.refreshTokenEnc ? decryptSecret(c.refreshTokenEnc) : c.platform === "meta" ? access : null;
  if (!refreshWith) throw new Error("Access token expired and no refresh token is stored. Reconnect in Settings.");
  const t = await connector.refresh(refreshWith);
  await db
    .update(platformConnections)
    .set({
      accessTokenEnc: encryptSecret(t.accessToken),
      refreshTokenEnc: t.refreshToken ? encryptSecret(t.refreshToken) : c.refreshTokenEnc,
      tokenExpiresAt: t.expiresAt ?? null,
      refreshTokenExpiresAt: t.refreshTokenExpiresAt ?? c.refreshTokenExpiresAt,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(platformConnections.platform, c.platform));
  return t.accessToken;
}

export type PlatformState = "connected" | "not_connected" | "disabled" | "not_configured" | "error";

export function platformState(platform: Platform, c: ConnectionRecord | null, factory: ConnectorFactory = connectorFromEnv): PlatformState {
  if (!env.platformEnabled(platform)) return "disabled";
  if (!factory(platform)) return "not_configured";
  if (!c?.accessTokenEnc) return "not_connected";
  if (!c.accountId || c.lastError) return "error";
  return "connected";
}
