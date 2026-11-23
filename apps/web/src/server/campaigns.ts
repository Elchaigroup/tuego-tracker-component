import { matchKey, type Platform } from "@tuego/core";
import type { Db } from "@/db/client";
import { adCampaigns } from "@/db/schema";

export interface CampaignRef {
  platform: Platform;
  id: string;
  name: string;
  status: string | null;
}

export type CampaignIndex = Map<string, CampaignRef>;

/**
 * utm_campaign → synced campaign, using the same keys as reporting: the explicit tag, the platform ID, then the name.
 * Status is whatever the platform reported at the last sync.
 */
export async function loadCampaignIndex(db: Db): Promise<CampaignIndex> {
  const rows = await db.select().from(adCampaigns);
  const index: CampaignIndex = new Map();
  for (const keyOf of [(r: (typeof rows)[number]) => r.utmCampaign, (r: (typeof rows)[number]) => r.id, (r: (typeof rows)[number]) => r.name]) {
    for (const r of rows) {
      const k = matchKey(keyOf(r));
      if (k && !index.has(k)) index.set(k, { platform: r.platform, id: r.id, name: r.name, status: r.status });
    }
  }
  return index;
}

export function resolveCampaign(index: CampaignIndex, utmCampaign: string | null | undefined): CampaignRef | null {
  const k = matchKey(utmCampaign);
  return k ? (index.get(k) ?? null) : null;
}
