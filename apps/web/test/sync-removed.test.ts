import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import type { AdPlatformConnector, CampaignInfo } from "@tuego/connectors";
import type { DailyInsight } from "@tuego/core";
import type { Db } from "@/db/client";
import { adCampaigns, adCreatives, adInsightsDaily, jobs, platformConnections } from "@/db/schema";
import { encryptSecret } from "@/lib/crypto";
import { loadDashboard } from "@/server/reporting";
import { ConnectorError } from "@tuego/connectors";
import { readMetaUsage } from "@tuego/connectors";
import { DbSyncService, effectiveAdStatus, effectiveCampaignStatus, metaNearLimit, PARTIAL_NOTE, pausedByNote, retryAt } from "@/server/sync-service";
import { testDb } from "./helpers";

// What happened in Microsoft Advertising: campaigns deleted there kept showing as Active, and an Active ad in a
// paused campaign kept showing as Active. The sync must follow the platform.

let db: Db;
let close: () => Promise<void>;
const range = { from: "2026-12-01", to: "2026-12-06" };

function connector(campaigns: CampaignInfo[]): AdPlatformConnector {
  return {
    platform: "linkedin",
    scopes: [],
    authorizationUrl: () => "",
    exchangeCode: async () => ({ accessToken: "a" }),
    refresh: async () => ({ accessToken: "a" }),
    listAccounts: async () => [],
    fetchCampaigns: async () => campaigns,
    fetchDailyInsights: async () => [],
  };
}

const status = async (table: typeof adCampaigns | typeof adCreatives, id: string) =>
  (await db.select({ s: table.status }).from(table).where(and(eq(table.platform, "linkedin"), eq(table.id, id))))[0]?.s;

beforeAll(async () => {
  process.env.TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  ({ db, close } = await testDb());
  await db.insert(platformConnections).values({ platform: "linkedin", accountId: "42", accessTokenEnc: encryptSecret("t"), tokenExpiresAt: "2099-01-01T00:00:00Z" });
});
afterAll(() => close());

describe("effectiveAdStatus", () => {
  it("shows an ad set to run inside a paused campaign as paused", () => {
    expect(effectiveAdStatus("ACTIVE", "PAUSED")).toBe("PAUSED");
    expect(effectiveAdStatus("ENABLED", "PAUSED")).toBe("PAUSED");
    expect(effectiveAdStatus("ACTIVE", "ACTIVE")).toBe("ACTIVE");
    expect(effectiveAdStatus("PAUSED", "ACTIVE")).toBe("PAUSED");
    expect(effectiveAdStatus("ACTIVE", null)).toBe("ACTIVE");
  });
});

describe("retryAt", () => {
  it("waits as long as the platform asks after a request limit, and ignores other errors", () => {
    const now = Date.parse("2026-12-12T10:46:00Z");
    const body = '{"error":{"code":429,"status":"RESOURCE_EXHAUSTED","details":[{"errors":[{"details":{"quotaErrorDetails":{"retryDelay": "76395s"}}}]}]}}';
    expect(retryAt(new ConnectorError("google_ads API 429 for https://x", "google_ads", 429, body), now)).toBe(now + 76395_000);
    expect(retryAt(new ConnectorError("tiktok API 429", "tiktok", 429, ""), now)).toBe(now + 1800_000);
    expect(retryAt(new ConnectorError("google_ads API 500", "google_ads", 500, ""), now)).toBeNull();
    // Meta, per ad account: "too many calls to this ad-account" (code 80004), sent as HTTP 400.
    const meta = '{"error":{"message":"There have been too many calls to this ad-account. Wait a bit and try again.","type":"OAuthException","code":80004}}';
    expect(retryAt(new ConnectorError("meta API 400: There have been too many calls to this ad-account.", "meta", 400, meta), now)).toBe(now + 1800_000);
    // Meta's passing outage (code 2) is not a rate limit.
    expect(retryAt(new ConnectorError("meta API 400: Service temporarily unavailable", "meta", 400, '{"error":{"code":2}}'), now)).toBeNull();
    expect(retryAt(new Error("fetch failed"), now)).toBeNull();
  });
});

describe("metaNearLimit", () => {
  it("holds Meta back from 75% usage until it has room again, and lets it run below that", () => {
    const at = Date.parse("2026-12-14T09:00:00Z");
    const usage = (pct: number, regain = 0) => new Headers({ "x-business-use-case-usage": JSON.stringify({ "77": [{ call_count: pct, estimated_time_to_regain_access: regain }] }) });
    readMetaUsage("https://graph.facebook.com/v24.0/act_77/ads", usage(60), at);
    expect(metaNearLimit("77", at + 60_000)).toBe(false);
    readMetaUsage("https://graph.facebook.com/v24.0/act_77/ads", usage(80), at);
    expect(metaNearLimit("77", at + 10 * 60_000)).toBe(true);
    expect(metaNearLimit("77", at + 16 * 60_000)).toBe(false);
    readMetaUsage("https://graph.facebook.com/v24.0/act_77/ads", usage(100, 40), at);
    expect(metaNearLimit("77", at + 30 * 60_000)).toBe(true);
    expect(metaNearLimit("77", at + 41 * 60_000)).toBe(false);
    expect(metaNearLimit(null)).toBe(false);
    // A pause saved on the connection holds across a restart, until its time.
    expect(pausedByNote("rate_limited until 2026-12-14T09:18:00.000Z: meta API 400", at)).toBe(true);
    expect(pausedByNote("rate_limited until 2026-12-14T09:18:00.000Z: meta API 400", at + 20 * 60_000)).toBe(false);
    expect(pausedByNote("fetch failed", at)).toBe(false);
  });
});

describe("effectiveCampaignStatus", () => {
  it("shows a switched-on campaign with no running ad as paused or ended", () => {
    // TikTok: campaign still ENABLE, every ad group past its end date.
    expect(effectiveCampaignStatus("ACTIVE", ["COMPLETED", "COMPLETED"])).toBe("COMPLETED");
    // Meta: campaign ACTIVE, its only ad paused.
    expect(effectiveCampaignStatus("ACTIVE", ["PAUSED"])).toBe("PAUSED");
    expect(effectiveCampaignStatus("ACTIVE", ["PAUSED", "REMOVED"])).toBe("PAUSED");
    expect(effectiveCampaignStatus("ACTIVE", ["REMOVED", "COMPLETED"])).toBe("COMPLETED");
    // One running ad (or one still in review, or of unknown status) keeps it active; no ads listed keeps the platform's status.
    expect(effectiveCampaignStatus("ACTIVE", ["PAUSED", "ACTIVE"])).toBe("ACTIVE");
    expect(effectiveCampaignStatus("ACTIVE", ["PAUSED", "PENDING_REVIEW"])).toBe("ACTIVE");
    expect(effectiveCampaignStatus("ENABLED", ["PAUSED", null])).toBe("ENABLED");
    expect(effectiveCampaignStatus("ACTIVE", [])).toBe("ACTIVE");
    expect(effectiveCampaignStatus("PAUSED", ["ACTIVE"])).toBe("PAUSED");
  });
});

describe("sync follows the platform", () => {
  it("closes campaigns and ads that were deleted, and pauses ads of a paused campaign", async () => {
    // First sync: two running campaigns, three ads, with platform dates.
    await new DbSyncService(db, () =>
      connector([
        { id: "A", name: "CAV Rental | GCC | Video", status: "ACTIVE", startedAt: "2026-11-20T00:00:00.000Z", creatives: [
          { id: "a1", name: "Bulk GPU rentals", status: "ACTIVE", startedAt: "2026-11-21T00:00:00.000Z" },
          { id: "a2", name: "Rent GPUs by the minute", status: "ACTIVE" },
        ] },
        { id: "B", name: "CAV Rental | US | Draft", status: "ACTIVE", creatives: [{ id: "b1", name: "Live GPU prices", status: "ACTIVE" }] },
      ]),
    ).syncPlatform({ platform: "linkedin", range }, "manual");

    // Second sync: B was deleted, a2 was deleted, A was paused (its remaining ad is still set to Active).
    const job = await new DbSyncService(db, () =>
      connector([{ id: "A", name: "CAV Rental | GCC | Video", status: "PAUSED", creatives: [{ id: "a1", name: "Bulk GPU rentals", status: "ACTIVE" }] }]),
    ).syncPlatform({ platform: "linkedin", range }, "manual");
    expect(job.status).toBe("succeeded");
    expect((job.result as { removedCampaigns: number }).removedCampaigns).toBe(1);

    expect(await status(adCampaigns, "A")).toBe("PAUSED");
    expect(await status(adCreatives, "a1")).toBe("PAUSED");
    expect(await status(adCreatives, "a2")).toBe("REMOVED");
    expect(await status(adCampaigns, "B")).toBe("REMOVED");
    expect(await status(adCreatives, "b1")).toBe("REMOVED");

    // A platform date is kept when a later sync doesn't send one.
    const [a] = await db.select().from(adCampaigns).where(eq(adCampaigns.id, "A"));
    expect(new Date(a!.startedAt!).toISOString()).toBe("2026-11-20T00:00:00.000Z");

    // Deleted with no delivery: not listed at all. The paused campaign still is, with its dates.
    const { report } = await loadDashboard(db, range, { includeUndeliveredAds: true });
    const ids = report.campaigns.map((c) => c.campaignId);
    expect(ids).toContain("A");
    expect(ids).not.toContain("B");
    const campA = report.campaigns.find((c) => c.campaignId === "A")!;
    expect(campA.creatives.map((c) => c.creativeId)).toEqual(["a1"]);
    expect(new Date(campA.creatives[0]!.dates!.startedAt!).toISOString()).toBe("2026-11-21T00:00:00.000Z");
    expect(campA.creatives[0]!.dates!.firstDelivery).toBeNull();
  });

  it("never closes everything when the platform answers with no campaigns", async () => {
    await new DbSyncService(db, () => connector([])).syncPlatform({ platform: "linkedin", range }, "manual");
    expect(await status(adCampaigns, "A")).toBe("PAUSED");
  });
  it("refreshes statuses on their own, without touching spend, and closes a campaign whose ads all stopped", async () => {
    const svc = new DbSyncService(db, () =>
      connector([{ id: "C", name: "TikTok | UAE | Reels", status: "ACTIVE", creatives: [{ id: "c1", name: "Reel", status: "COMPLETED" }, { id: "c2", name: "Reel 2", status: "PAUSED" }] }]),
    );
    const before = await db.select().from(jobs);
    expect(await svc.refreshStatuses()).toEqual([expect.objectContaining({ platform: "linkedin", campaigns: 1 })]);
    expect(await status(adCampaigns, "C")).toBe("PAUSED");
    expect(await status(adCreatives, "c1")).toBe("COMPLETED");
    expect((await db.select().from(jobs)).length).toBe(before.length);
  });

  it("keeps the last known video views and conversions when the platform answers only spend, impressions and clicks", async () => {
    const day = { platform: "linkedin" as const, date: "2026-12-05", campaignId: "P", campaignName: "P", creativeId: "p1", currency: "AED", impressions: 1000, clicks: 10 };
    const withInsights = (rows: DailyInsight[]): AdPlatformConnector => ({ ...connector([{ id: "P", name: "P", status: "ACTIVE", creatives: [{ id: "p1", name: "p1", status: "ACTIVE" }] }]), fetchDailyInsights: async () => rows });
    await new DbSyncService(db, () => withInsights([{ ...day, spend: 50, videoViews: 400, conversions: 3, outboundClicks: 8 }])).syncPlatform({ platform: "linkedin", range }, "manual");
    await new DbSyncService(db, () => withInsights([{ ...day, spend: 70, impressions: 1500, videoViews: 0, conversions: 0, partial: true }])).syncPlatform({ platform: "linkedin", range }, "manual");
    const [row] = await db.select().from(adInsightsDaily).where(eq(adInsightsDaily.creativeId, "p1"));
    expect(row).toMatchObject({ spend: 70, impressions: 1500, videoViews: 400, conversions: 3, outboundClicks: 8 });
    const [conn] = await db.select().from(platformConnections).where(eq(platformConnections.platform, "linkedin"));
    expect(conn!.lastError).toBe(PARTIAL_NOTE);
  });
});
