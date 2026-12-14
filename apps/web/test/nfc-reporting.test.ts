import { eq } from "drizzle-orm";
import { expect, test, vi } from "vitest";
import type { AdPlatformConnector } from "@tuego/connectors";
import { adCampaigns, adCreatives, platformConnections, sites, siteTrafficDaily } from "@/db/schema";
import { reportCreativeAliases } from "@/lib/brands";
import { encryptSecret } from "@/lib/crypto";
import { loadCampaignIndex, resolveCampaign } from "@/server/campaigns";
import { handleIngestPost } from "@/server/ingest";
import { loadDashboard, setCampaignUtm } from "@/server/reporting";
import { DbSyncService } from "@/server/sync-service";
import { testBrandDb } from "./helpers";

const platform = "tiktok";
const accountId = "7715735287674109972";
const campaignId = "1884452323253250";
const utmCampaign = "nfc_uae_6x15_261213_tt";
const ads = [
  ["1884456151216178", "a1_cullinan_15s_tt"],
  ["1884456152981602", "a2_senna_15s_tt"],
  ["1884456152435841", "a3_300sl_15s_tt"],
  ["1884456150869041", "b1_cullinan_15s_tt"],
  ["1884456152343617", "b2_senna_15s_tt"],
  ["1884456150897762", "b3_300sl_15s_tt"],
] as const;
const [b2, content] = ads[4];

test("NFC aliases require the reporting ID, brand, platform, advertiser and campaign", () => {
  for (const [id, tag] of ads) expect(reportCreativeAliases("nfc", platform, accountId, campaignId, id)).toEqual([tag]);
  expect(reportCreativeAliases("cav", platform, accountId, campaignId, b2)).toEqual([]);
  expect(reportCreativeAliases("nfc", "meta", accountId, campaignId, b2)).toEqual([]);
  expect(reportCreativeAliases("nfc", platform, null, campaignId, b2)).toEqual([]);
  expect(reportCreativeAliases("nfc", platform, accountId, "other", b2)).toEqual([]);
  expect(reportCreativeAliases("nfc", platform, accountId, campaignId, "other")).toEqual([]);
});

test("an NFC enquiry and GA4 sessions keep their ad after a sync with no URLs", async () => {
  const { db, close } = await testBrandDb("nfc");
  const date = "2026-12-13";
  const range = { from: date, to: date };
  const tag = { utmSource: platform, utmMedium: "paid_social", utmCampaign, utmContent: content };
  const connector: AdPlatformConnector = {
    platform, scopes: [], authorizationUrl: () => "",
    exchangeCode: async () => ({ accessToken: "test" }), refresh: async () => ({ accessToken: "test" }), listAccounts: async () => [],
    fetchCampaigns: async () => [{ id: campaignId, name: "NFC", status: "ACTIVE", creatives: ads.map(([id]) => ({ id, name: "Same title" })) }],
    fetchDailyInsights: async () => [{
      platform, date, campaignId, campaignName: "NFC", creativeId: b2, spend: 10, currency: "AED", impressions: 400, clicks: 4, videoViews: 200, conversions: 0,
    }],
  };
  try {
    vi.stubEnv("TIKTOK_ENABLED", "true");
    vi.stubEnv("TOKEN_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
    await db.insert(platformConnections).values({ platform, accountId, accessTokenEnc: encryptSecret("test") });
    const service = new DbSyncService(db, () => connector, "nfc");
    const sync = async () => expect((await service.syncPlatform({ platform, range }, "cron")).status).toBe("succeeded");
    await sync();
    await setCampaignUtm(db, platform, campaignId, utmCampaign);
    await db.insert(sites).values({ slug: "nfcars.ai", name: "NFC", siteKey: "test-nfc", allowedOrigins: ["https://nfcars.ai"] });
    const result = await handleIngestPost(db, new Request("http://localhost/api/ingest/enquiries", {
      method: "POST", headers: { "Content-Type": "application/json", "X-Site-Key": "test-nfc" },
      body: JSON.stringify({
        submission_id: crypto.randomUUID(), submitted_at: date + "T10:00:00Z", site: "nfcars.ai", form: "pilot_application",
        fields: { work_email: "dealer@acme.ae", company: "Acme Motors", licence_emirate: "dubai", cars_in_stock: 80, test_car: "Porsche 911" },
        attribution: { utm_source: platform, utm_medium: "paid_social", utm_campaign: utmCampaign, utm_content: content },
        consent: { analytics: true, marketing: false },
      }),
    }));
    expect(result.status).toBe(201);
    expect((await result.json()).test).toBe(false);
    await db.insert(siteTrafficDaily).values(ads.map(([, utmContent], i) => ({ ...tag, utmContent, date, propertyId: "test", sessions: i + 1 })));
    await sync();
    for (const options of [{ brand: "nfc" }, {}]) {
      const { report } = await loadDashboard(db, range, options);
      const campaign = report.campaigns[0]!;
      expect(campaign).toMatchObject({ spend: 10, enquiries: 1, measuredSessions: 21 });
      expect(campaign.creatives).toHaveLength(6);
      ads.forEach(([id, utmContent], i) => {
        expect(campaign.creatives.find((ad) => ad.creativeId === id)).toMatchObject({ utmContent, measuredSessions: i + 1, enquiries: id === b2 ? 1 : 0 });
      });
    }
    // In case of a shared campaign tag, the enquiry index must use the same mapping.
    await db.insert(adCampaigns).values({ platform, id: "other", name: "Other", utmCampaign });
    expect(resolveCampaign(await loadCampaignIndex(db), tag)?.id).toBe(campaignId);
    expect(resolveCampaign(await loadCampaignIndex(db, "tuego"), tag)).toBeNull();
    await db.update(platformConnections).set({ accountId: "other" });
    expect(resolveCampaign(await loadCampaignIndex(db, "nfc"), tag)).toBeNull();
    await db.update(platformConnections).set({ accountId });
    await db.update(adCreatives).set({ utmContent: "manual", detectedUtmContent: ["observed"] }).where(eq(adCreatives.id, b2));
    const index = await loadCampaignIndex(db, "nfc");
    expect(resolveCampaign(index, tag)).toBeNull();
    for (const utmContent of ["manual", "observed", b2]) expect(resolveCampaign(index, { ...tag, utmContent })?.id).toBe(campaignId);
  } finally {
    vi.unstubAllEnvs();
    await close();
  }
});
