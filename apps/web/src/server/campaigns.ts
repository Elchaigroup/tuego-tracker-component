import { indexPaidCampaign, platformCampaignKey, resolvePaidCampaign, type PaidCampaignIndex, type Platform } from "@tuego/core";
import type { Db } from "@/db/client";
import { adCampaigns, adCreatives } from "@/db/schema";
import { DEFAULT_BRAND, includesReportSource, reportCampaignAliases, type BrandId } from "@/lib/brands";

export interface CampaignRef {
  platform: Platform;
  id: string;
  name: string;
  status: string | null;
}

export type CampaignIndex = PaidCampaignIndex<CampaignRef>;

/** Resolve a shared campaign tag only when its creative identifies a single campaign. */
export async function loadCampaignIndex(db: Db, brand: BrandId = DEFAULT_BRAND): Promise<CampaignIndex> {
  const [rows, ads] = await Promise.all([db.select().from(adCampaigns), db.select().from(adCreatives)]);
  const creativeTagsByCampaign = new Map<string, string[]>();
  for (const ad of ads) {
    const key = platformCampaignKey(ad.platform, ad.campaignId);
    const tags = creativeTagsByCampaign.get(key) ?? [];
    tags.push(ad.id, ...(ad.detectedUtmContent ?? []));
    if (ad.utmContent) tags.push(ad.utmContent);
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
