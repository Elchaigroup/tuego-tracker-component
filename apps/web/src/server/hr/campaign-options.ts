import { desc } from "drizzle-orm";
import type { Db } from "@/db/client";
import { adCampaigns } from "@/db/schema";
import { PLATFORM_SOURCE, SOURCE_LABEL } from "@/lib/hr";

/** Synced ad campaigns to link a job to, newest first. */
export async function campaignOptions(db: Db): Promise<{ key: string; label: string }[]> {
  const rows = await db.select({ platform: adCampaigns.platform, id: adCampaigns.id, name: adCampaigns.name }).from(adCampaigns).orderBy(desc(adCampaigns.firstSeenAt));
  return rows.map((c) => ({ key: `${c.platform}:${c.id}`, label: `${SOURCE_LABEL[PLATFORM_SOURCE[c.platform] ?? "other"]} · ${c.name}` }));
}
