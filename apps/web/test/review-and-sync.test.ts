import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { AdPlatformConnector } from "@tuego/connectors";
import type { Db } from "@/db/client";
import { adCampaigns, adCreatives, adInsightsDaily, enquiries, jobs, platformConnections, reviewers } from "@/db/schema";
import { encryptSecret } from "@/lib/crypto";
import { listAudit, saveReview } from "@/server/enquiries";
import { handleIngestPost } from "@/server/ingest";
import { loadDashboard } from "@/server/reporting";
import { DbSyncService } from "@/server/sync-service";
import { syncAnalytics } from "@/server/analytics";
import { payload, post, seedSite, testDb } from "./helpers";

let db: Db;
let close: () => Promise<void>;

beforeAll(async () => {
  process.env.TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  ({ db, close } = await testDb());
  await seedSite(db);
  await db.insert(reviewers).values({ email: "reviewer@elchaigroup.com", role: "reviewer" });
});
afterAll(() => close());

describe("review with audit log", () => {
  it("saves review fields and records who changed what", async () => {
    const res = await handleIngestPost(db, post(payload({}, { work_email: "audit@acme.ae" })));
    const { submission_id } = await res.json();
    const [e] = await db.select().from(enquiries).where(eq(enquiries.submissionId, submission_id));

    const changed = await saveReview(
      db,
      {
        enquiryId: e!.id,
        reviewer: "reviewer@elchaigroup.com",
        status: "qualified",
        reason: "COO, Dubai, fits",
        salesConversationHeld: true,
        agreedNextStep: "Demo on Thursday",
        decisionRole: "decision_maker",
        workflowFit: "fits",
      },
      "reviewer@elchaigroup.com",
    );
    expect(changed.sort()).toEqual(["agreedNextStep", "decisionRole", "reason", "reviewer", "salesConversationHeld", "status", "workflowFit"]);
    const audit = await listAudit(db, "enquiry", e!.id);
    const status = audit.find((a) => a.field === "status")!;
    expect(status).toMatchObject({ actor: "reviewer@elchaigroup.com", from: "new", to: "qualified" });

    // Saving the same values changes nothing and writes no audit rows.
    const again = await saveReview(
      db,
      { enquiryId: e!.id, reviewer: "reviewer@elchaigroup.com", status: "qualified", reason: "COO, Dubai, fits", salesConversationHeld: true, agreedNextStep: "Demo on Thursday", decisionRole: "decision_maker", workflowFit: "fits" },
      "reviewer@elchaigroup.com",
    );
    expect(again).toEqual([]);
    expect(await listAudit(db, "enquiry", e!.id)).toHaveLength(audit.length);
  });

  it("refuses a reviewer who is not on the list", async () => {
    const [e] = await db.select().from(enquiries).limit(1);
    await expect(
      saveReview(db, { enquiryId: e!.id, reviewer: "someone@else.com", status: "new", reason: null, salesConversationHeld: false, agreedNextStep: null, decisionRole: "unknown", workflowFit: "unknown" }, "x"),
    ).rejects.toThrow(/reviewer list/);
  });
});

describe("sync service and dashboard", () => {
  const fake: AdPlatformConnector = {
    platform: "linkedin",
    scopes: [],
    authorizationUrl: () => "",
    exchangeCode: async () => ({ accessToken: "a" }),
    refresh: async () => ({ accessToken: "a" }),
    listAccounts: async () => [],
    fetchCampaigns: async () => [{ id: "111", name: "TUEGO Launch", status: "ACTIVE", creatives: [{ id: "999", name: "Video A" }] }],
    fetchDailyInsights: async (_ctx, range) => [
      { platform: "linkedin", date: range.from, campaignId: "111", campaignName: "TUEGO Launch", creativeId: "999", creativeName: "Video A", spend: 250, currency: "AED", impressions: 1000, clicks: 20, videoViews: 300, conversions: 1 },
      { platform: "linkedin", date: range.to, campaignId: "111", campaignName: "TUEGO Launch", creativeId: "999", creativeName: "Video A", spend: 250, currency: "AED", impressions: 1000, clicks: 25, videoViews: 200, conversions: 0 },
    ],
  };

  it("records a skipped job when the platform is not connected", async () => {
    const svc = new DbSyncService(db, () => fake);
    const job = await svc.syncPlatform({ platform: "linkedin", range: { from: "2026-11-20", to: "2026-11-21" } }, "manual", "t");
    expect(job.status).toBe("skipped");
  });

  it("syncs insights, records the job, and feeds the cost per qualified enquiry", async () => {
    await db.insert(platformConnections).values({ platform: "linkedin", accountId: "42", accessTokenEnc: encryptSecret("token"), tokenExpiresAt: "2099-01-01T00:00:00Z" });
    const svc = new DbSyncService(db, () => fake);
    const range = { from: "2026-11-20", to: "2026-11-21" };
    const job = await svc.syncPlatform({ platform: "linkedin", range }, "cron");
    expect(job.status).toBe("succeeded");
    expect(job.result).toMatchObject({ campaigns: 1, insightRows: 2 });
    // Re-running replaces the window rather than doubling it.
    await svc.syncPlatform({ platform: "linkedin", range }, "cron");
    const rows = await db.select().from(adInsightsDaily);
    expect(rows.reduce((s, r) => s + Number(r.spend), 0)).toBe(500);
    expect((await db.select().from(jobs)).length).toBe(3);

    // The enquiries from the tests above used utm_campaign=tuego_launch; match it via the campaign name? No: tag it.
    const { setCampaignUtm } = await import("@/server/reporting");
    await setCampaignUtm(db, "linkedin", "111", "tuego_launch");
    const data = await loadDashboard(db, range);
    const c = data.report.campaigns[0]!;
    expect(c.spend).toBe(500);
    expect(c.videoViews).toBe(500);
    expect(c.campaignStatus).toBe("ACTIVE");
    expect(c.qualifiedContacts).toBe(1); // only the audit test's enquiry was qualified
    expect(c.costPerQualified).toBe(500);
    expect(c.overBenchmark).toBe(false);
  });

  it("remembers every tag an ad has used, so a republished ad's old tag stays shared", async () => {
    const range = { from: "2026-11-20", to: "2026-11-21" };
    const withTags = (original: string[], republished: string[]): AdPlatformConnector => ({
      ...fake,
      fetchCampaigns: async () => [{ id: "222", name: "General Reel", status: "ACTIVE", creatives: [{ id: "801", name: "Original", utmContent: original }, { id: "802", name: "Republished", utmContent: republished }] }],
    });
    await new DbSyncService(db, () => withTags(["general_42s"], ["general_42s"])).syncPlatform({ platform: "linkedin", range }, "cron");
    // The republished ad gets its own tag; the original keeps the old one.
    await new DbSyncService(db, () => withTags(["general_42s"], ["general_42s_r2"])).syncPlatform({ platform: "linkedin", range }, "cron");
    const { adCreatives } = await import("@/db/schema");
    const rows = await db.select({ id: adCreatives.id, tags: adCreatives.detectedUtmContent }).from(adCreatives).where(eq(adCreatives.campaignId, "222"));
    const tags = Object.fromEntries(rows.map((r) => [r.id, r.tags]));
    expect(tags["801"]).toEqual(["general_42s"]);
    expect(tags["802"]).toEqual(["general_42s", "general_42s_r2"]);
  });

  it("matches enquiries to a campaign by the tags read from its ads, with no manual tag", async () => {
    const { setCampaignUtm } = await import("@/server/reporting");
    await setCampaignUtm(db, "linkedin", "111", null);
    const range = { from: "2026-11-20", to: "2026-11-21" };
    const tagged: AdPlatformConnector = {
      ...fake,
      fetchCampaigns: async () => [{ id: "111", name: "TUEGO Launch", status: "ACTIVE", utmCampaigns: ["tuego_launch"], creatives: [{ id: "999", name: "Video A", utmContent: ["video_a"] }] }],
    };
    expect((await new DbSyncService(db, () => tagged).syncPlatform({ platform: "linkedin", range }, "cron")).status).toBe("succeeded");
    const c = (await loadDashboard(db, range)).report.campaigns[0]!;
    expect(c.utmCampaign).toBe("tuego_launch");
    expect(c.qualifiedContacts).toBe(1);
    const { loadCampaignIndex, resolveCampaign } = await import("@/server/campaigns");
    expect(resolveCampaign(await loadCampaignIndex(db), { utmSource: "linkedin", utmMedium: "paid_social", utmCampaign: "TUEGO_LAUNCH" })?.id).toBe("111");
  });

  it("records a failed job with the error when the platform API fails", async () => {
    const broken = { ...fake, fetchCampaigns: async () => Promise.reject(new Error("LinkedIn API 401")) };
    const job = await new DbSyncService(db, () => broken).syncPlatform({ platform: "linkedin", range: { from: "2026-11-20", to: "2026-11-21" } }, "manual");
    expect(job.status).toBe("failed");
    expect(job.error).toContain("401");
    const [conn] = await db.select().from(platformConnections);
    expect(conn!.lastError).toContain("401");
  });
});

describe("GA4 analytics sync", () => {
  it("skips without credentials, then stores traffic and adds sessions to the matching campaign", async () => {
    process.env.GA4_PROPERTY_ID = "563713184";
    const range = { from: "2026-11-20", to: "2026-11-21" };
    const skipped = await syncAnalytics(db, range, "manual", "t", () => null);
    expect(skipped.status).toBe("skipped");

    const fakeGa = {
      source: "ga4" as const,
      checkAccess: async () => ({ propertyName: "properties/563713184" }),
      fetchDailyTraffic: async () => [
        { date: "2026-11-20", utmCampaign: "tuego_launch", utmSource: "linkedin", utmMedium: "paid_social", utmContent: "999", sessions: 30, engagedSessions: 20, totalUsers: 28, keyEvents: 1 },
        { date: "2026-11-20", utmCampaign: null, utmSource: "google", utmMedium: "organic", utmContent: null, sessions: 12, engagedSessions: 6, totalUsers: 12, keyEvents: 0 },
      ],
    };
    const job = await syncAnalytics(db, range, "cron", undefined, () => fakeGa);
    expect(job.status).toBe("succeeded");
    expect(job.kind).toBe("analytics_sync");
    await syncAnalytics(db, range, "cron", undefined, () => fakeGa); // re-run replaces, not doubles

    const data = await loadDashboard(db, range);
    expect(data.report.hasTraffic).toBe(true);
    expect(data.report.campaigns[0]!.sessions).toBe(30);
    expect(data.report.unattributed.sessions).toBe(12);
    expect(data.traffic.reduce((s, t) => s + t.sessions, 0)).toBe(42);
  });
});

it("includes synced ads without delivery in the Paid ads view", async () => {
  const { db, close } = await testDb();
  try {
    const platform = "meta" as const;
    const campaigns = ["first", "second"];
    const ads = campaigns.flatMap((campaignId) =>
      [1, 2, 3].map((n) => ({ platform, campaignId, id: `${campaignId}-${n}`, name: `Video ${n}` })),
    );
    await db.insert(adCampaigns).values(campaigns.map((id) => ({ platform, id, name: id, status: "ACTIVE" })));
    await db.insert(adCreatives).values(ads);
    await db.insert(adInsightsDaily).values(["2026-11-20", "2026-11-21"].map((date) => ({
      platform, date, campaignId: "first", creativeId: "first-1", spend: 25, landingPageViews: 3,
    })));

    const range = { from: "2026-11-20", to: "2026-11-21" };
    const { report } = await loadDashboard(db, range, { includeUndeliveredAds: true });
    expect(report.campaigns.map((c) => c.creatives.map((ad) => ad.creativeId))).toEqual([
      ["first-1", "first-2", "first-3"],
      ["second-1", "second-2", "second-3"],
    ]);
    expect(report.campaigns[0]!.creatives.map((ad) => ad.spend)).toEqual([50, 0, 0]);
    expect(report.campaigns[0]!.landingPageViews).toBe(6);
    expect(report.totals.spend).toBe(50);
  } finally {
    await close();
  }
});

it("matches a Sales A/B enquiry by a unique creative tag without reassigning a shared historical tag", async () => {
  const { db, close } = await testDb();
  try {
    await seedSite(db);
    const platform = "meta" as const;
    const campaignTag = "tuego_uae_sales_outreach";
    const originalTag = "human_approval_30s";
    const reelTag = "human_approval_reel_gmail_b_v1";
    const original = "sales-original";
    const campaignA = "sales-a";
    const campaignB = "sales-b";
    const adA = "120253170125030389";
    const adB = "120253170800600389";

    await db.insert(adCampaigns).values([original, campaignA, campaignB].map((id) => ({
      platform, id, name: id, detectedUtmCampaign: [campaignTag],
    })));
    await db.insert(adCreatives).values([
      { platform, campaignId: original, id: "old-ad", detectedUtmContent: [originalTag] },
      { platform, campaignId: campaignA, id: adA, detectedUtmContent: [originalTag] },
      { platform, campaignId: campaignB, id: adB, detectedUtmContent: [reelTag] },
    ]);
    await db.insert(adInsightsDaily).values({
      platform, date: "2026-11-20", campaignId: original, creativeId: "old-ad", spend: 20, conversions: 13,
    });

    const tag = (utmContent: string) => ({ utmSource: "meta", utmMedium: "paid_social", utmCampaign: campaignTag, utmContent });
    for (const [index, utmContent] of [originalTag, reelTag, adA].entries()) {
      const result = await handleIngestPost(db, post(payload({
        attribution: { utm_source: "meta", utm_medium: "paid_social", utm_campaign: campaignTag, utm_content: utmContent },
      }, { work_email: `sales-${index}@acme.ae` })));
      expect(result.ok).toBe(true);
      expect((await result.json()).test).toBe(false);
    }

    const { loadCampaignIndex, resolveCampaign } = await import("@/server/campaigns");
    const index = await loadCampaignIndex(db);
    expect(resolveCampaign(index, tag(originalTag))).toBeNull();
    expect(resolveCampaign(index, tag(reelTag))?.id).toBe(campaignB);
    expect(resolveCampaign(index, tag(adA))?.id).toBe(campaignA);

    const { report } = await loadDashboard(db, { from: "2026-11-20", to: "2026-11-20" });
    const byId = new Map(report.campaigns.map((campaign) => [campaign.campaignId, campaign]));
    expect(byId.get(original)).toMatchObject({ platformConversions: 13, enquiries: 0 });
    expect(byId.get(campaignA)?.creatives).toMatchObject([{ creativeId: adA, enquiries: 1 }]);
    expect(byId.get(campaignB)?.creatives).toMatchObject([{ creativeId: adB, enquiries: 1 }]);
    expect(report.unattributed.enquiries).toBe(1);
  } finally {
    await close();
  }
});

describe("ad status", () => {
  it("stores each ad's own status and marks an ad the platform stopped returning as removed", async () => {
    const range = { from: "2026-11-20", to: "2026-11-21" };
    const listing = (ads: { id: string; status: string }[]): AdPlatformConnector => ({
      platform: "linkedin",
      scopes: [],
      authorizationUrl: () => "",
      exchangeCode: async () => ({ accessToken: "a" }),
      refresh: async () => ({ accessToken: "a" }),
      listAccounts: async () => [],
      fetchDailyInsights: async () => [],
      fetchCampaigns: async () => [{ id: "333", name: "General Reel", status: "ACTIVE", creatives: ads.map((a) => ({ id: a.id, name: a.id, status: a.status })) }],
    });
    await new DbSyncService(db, () => listing([{ id: "a1", status: "ACTIVE" }, { id: "a2", status: "ACTIVE" }])).syncPlatform({ platform: "linkedin", range }, "cron");
    // a1 is paused, a2 archived (no longer listed).
    await new DbSyncService(db, () => listing([{ id: "a1", status: "PAUSED" }])).syncPlatform({ platform: "linkedin", range }, "cron");
    const rows = await db.select({ id: adCreatives.id, status: adCreatives.status }).from(adCreatives).where(eq(adCreatives.campaignId, "333"));
    expect(Object.fromEntries(rows.map((r) => [r.id, r.status]))).toEqual({ a1: "PAUSED", a2: "REMOVED" });
  });
});
