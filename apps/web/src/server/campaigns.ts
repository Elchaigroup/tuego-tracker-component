import { indexAttribution, matchKey, paidCampaignKey, platformCampaignKey, type Platform } from "@tuego/core";
import type { Db } from "@/db/client";
import { adCampaigns } from "@/db/schema";
import { DEFAULT_BRAND, includesReportSource, reportCampaignAliases, type BrandId } from "@/lib/brands";

export interface CampaignRef {
  platform: Platform;
  id: string;
  name: string;
  status: string | null;
}

export type CampaignIndex = Map<string, CampaignRef | null>;

/** Index explicit paid-platform tags and literal campaign IDs. Ambiguous tags stay unresolved. */
export async function loadCampaignIndex(db: Db, brand: BrandId = DEFAULT_BRAND): Promise<CampaignIndex> {
  const rows = await db.select().from(adCampaigns);
  const index: CampaignIndex = new Map();
  for (const row of rows) {
    if (!includesReportSource(brand, row.platform)) continue;
    const ref = { platform: row.platform, id: row.id, name: row.name, status: row.status };
    for (const value of [row.utmCampaign, ...(row.detectedUtmCampaign ?? []), ...reportCampaignAliases(brand, row.platform, row.id), row.id]) {
      const key = matchKey(value);
      if (key) indexAttribution(index, platformCampaignKey(row.platform, key), ref, (a, b) => a.id === b.id);
    }
  }
  return index;
}

export function resolveCampaign(index: CampaignIndex, tag: {
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
}): CampaignRef | null {
  const key = paidCampaignKey(tag.utmSource, tag.utmMedium, tag.utmCampaign);
  return key ? index.get(key) ?? null : null;
}
