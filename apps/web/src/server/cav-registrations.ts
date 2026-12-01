import type { DateRange } from "@tuego/core";
import { z } from "zod";
import { brandEnv } from "@/lib/brands";
import { resolveCampaign, type CampaignIndex } from "./campaigns";

const reportSchema = z.object({
  from: z.string(),
  to: z.string(),
  timeZone: z.literal("Asia/Dubai"),
  talkToSales: z.number().int().nonnegative(),
  stripeTopUps: z.number().int().nonnegative(),
  rows: z.array(z.object({
    utmSource: z.string().nullable(),
    utmMedium: z.string().nullable(),
    utmCampaign: z.string().nullable(),
    utmContent: z.string().nullable(),
    registrations: z.number().int().nonnegative(),
  })),
});

export interface CavRegistrations {
  total: number;
  unmatched: number;
  talkToSales: number;
  stripeTopUps: number;
  byPlatform: Record<string, number>;
  byCampaign: Record<string, number>;
}

export async function loadCavRegistrations(range: DateRange, index: CampaignIndex): Promise<CavRegistrations | null> {
  const endpoint = brandEnv("cav", "REGISTRATION_REPORT_URL");
  const token = brandEnv("cav", "REGISTRATION_REPORT_TOKEN");
  if (!endpoint || !token) return null;
  try {
    const url = new URL(endpoint);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    url.search = new URLSearchParams({ from: range.from, to: range.to }).toString();
    const response = await fetch(url, {
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) return null;
    const parsed = reportSchema.safeParse(await response.json());
    if (!parsed.success || parsed.data.from !== range.from || parsed.data.to !== range.to) return null;
    const out: CavRegistrations = {
      total: 0, unmatched: 0, byCampaign: {}, byPlatform: {},
      talkToSales: parsed.data.talkToSales, stripeTopUps: parsed.data.stripeTopUps,
    };
    for (const row of parsed.data.rows) {
      out.total += row.registrations;
      const matched = resolveCampaign(index, row);
      if (matched) {
        const key = matched.platform + ":" + matched.id;
        out.byCampaign[key] = (out.byCampaign[key] ?? 0) + row.registrations;
        out.byPlatform[matched.platform] = (out.byPlatform[matched.platform] ?? 0) + row.registrations;
      } else {
        out.unmatched += row.registrations;
      }
    }
    return out;
  } catch {
    return null;
  }
}
