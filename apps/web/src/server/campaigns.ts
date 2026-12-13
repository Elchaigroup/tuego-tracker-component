import { indexPaidCampaign, platformCampaignKey, resolvePaidCampaign, type PaidCampaignIndex, type Platform } from "@tuego/core";
import { eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { adCampaigns, adCreatives, platformConnections } from "@/db/schema";
import { DEFAULT_BRAND, includesReportSource, reportCampaignAliases, reportCreativeAliases, type BrandId } from "@/lib/brands";

export interface CampaignRef {
  platform: Platform;
  id: string;
  name: string;
  status: string | null;
}

export type CampaignIndex = PaidCampaignIndex<CampaignRef>;

/** Overview and enquiry callers can pass only a brand-scoped database. Check the schema as well as any requested brand. */
export async function loadCreativeTags(db: Db, brand?: BrandId) {
  const [connection] = !brand || brand === "nfc"
    ? await db.select({ schema: sql<string>`current_schema()`, accountId: platformConnections.accountId })
        .from(platformConnections).where(eq(platformConnections.platform, "tiktok"))
    : [];

  return (platform: Platform, campaignId: string, id: string, explicit: string | null, detected: string[] | null) => {
    const tags = [...(detected ?? [])];
    if (explicit) tags.unshift(explicit);
    else if (connection?.schema === "nfc") {
      tags.push(...reportCreativeAliases(connection.schema, platform, connection.accountId, campaignId, id));
    }
    // Preserve the platform ID and all detected tags, including historical tags shared by multiple ads.
    return [...new Set([...tags, id])];
  };
}

/** Resolve a shared campaign tag only when its creative identifies a single campaign. */
export async function loadCampaignIndex(db: Db, requestedBrand?: BrandId): Promise<CampaignIndex> {
  const brand = requestedBrand ?? DEFAULT_BRAND;
  const [rows, ads, creativeTags] = await Promise.all([db.select().from(adCampaigns), db.select().from(adCreatives), loadCreativeTags(db, requestedBrand)]);
  const creativeTagsByCampaign = new Map<string, string[]>();
  for (const ad of ads) {
    const key = platformCampaignKey(ad.platform, ad.campaignId);
    const tags = creativeTagsByCampaign.get(key) ?? [];
    tags.push(...creativeTags(ad.platform, ad.campaignId, ad.id, ad.utmContent, ad.detectedUtmContent));
    creativeTagsByCampaign.set(key, tags);
  }
  const index: CampaignIndex = new Map();
  for (const row of rows) {
    if (!includesReportSource(brand, row.platform)) continue;
    const ref = { platform: row.platform, id: row.id, name: row.name, status: row.status };
    const tags = [...(row.detectedUtmCampaign ?? []), ...reportCampaignAliases(brand, row.platform, row.id), row.id];
    if (row.utmCampaign) tags.push(row.utmCampaign);
    indexPaidCampaign(index, row.platform, tags, creativeTagsByCampaign.get(platformCampaignKey(row.platform, row.id)) ?? null, ref);
  }
  return index;
}

export function resolveCampaign(index: CampaignIndex, tag: {
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  utmContent?: string | null;
}): CampaignRef | null {
  return resolvePaidCampaign(index, tag);
}
