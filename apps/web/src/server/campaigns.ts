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
 * utm_campaign → synced campaign, using the same keys as reporting: the explicit tag, the tags read from the ads,
 * the platform ID, then the name.
 * Status is whatever the platform reported at the last sync.
 */
export async function loadCampaignIndex(db: Db): Promise<CampaignIndex> {
  const rows = await db.select().from(adCampaigns);
  const index: CampaignIndex = new Map();
  type Row = (typeof rows)[number];
  const keySets: ((r: Row) => (string | null)[])[] = [(r) => [r.utmCampaign], (r) => r.detectedUtmCampaign ?? [], (r) => [r.id], (r) => [r.name]];
  for (const keysOf of keySets) {
    for (const r of rows) {
      for (const value of keysOf(r)) {
        const k = matchKey(value);
        if (k && !index.has(k)) index.set(k, { platform: r.platform, id: r.id, name: r.name, status: r.status });
      }
    }
  }
  return index;
}

export function resolveCampaign(index: CampaignIndex, utmCampaign: string | null | undefined): CampaignRef | null {
  const k = matchKey(utmCampaign);
  return k ? (index.get(k) ?? null) : null;
}
