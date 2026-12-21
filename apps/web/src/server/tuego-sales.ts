import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { DateRange, JobRecord, JobTrigger } from "@tuego/core";
import type { Db } from "@/db/client";
import { jobs, salesLineDays } from "@/db/schema";
import { brandById, brandEnv, type BrandId } from "@/lib/brands";
import { dubaiDate } from "./report-calendar";
import { lineOrderFromName } from "./sales-lines";

// The TUEGO Sales sync: the tracker pulls NFC's Sales numbers from TUEGO (docs/ingest-contract.md, "NFC Sales lines").
// GET <NFC_TUEGO_SALES_NUMBERS_URL>?from=YYYY-MM-DD&to=YYYY-MM-DD with the header X-Numbers-Key. Counts only.

/** Brands whose Sales numbers come from TUEGO. */
export const TUEGO_SALES_BRANDS: readonly BrandId[] = ["nfc"];

/** The brand's numbers endpoint and key: NFC_TUEGO_SALES_NUMBERS_URL and NFC_TUEGO_SALES_NUMBERS_KEY for NFC. */
export const tuegoSalesSettings = (brand: BrandId) => ({
  url: brandEnv(brand, "TUEGO_SALES_NUMBERS_URL"),
  key: brandEnv(brand, "TUEGO_SALES_NUMBERS_KEY"),
});

const count = z.number().int().nonnegative();
const utm = z
  .string()
  .nullish()
  .transform((v) => v ?? "");
const day = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  outreach_id: z.string().min(1),
  outreach_name: z.string(),
  leads: count,
  drafts: count,
  sent: count,
  replies: z.record(z.string(), count),
  origins: z.array(z.object({ utm_source: utm, utm_medium: utm, utm_campaign: utm, utm_content: utm, leads: count })),
  qualified: count,
  walkthroughs: count,
  verifications: count,
  credits: count,
});
const answer = z.object({ time_zone: z.string(), days: z.array(day) });

const REFUSED: Record<number, string> = {
  401: "TUEGO refused the numbers key (401)",
  404: "TUEGO has no numbers key set (404)",
  422: "TUEGO refused the date range (422)",
};

/** The days to pull: the last `days` days and today, in Dubai dates as TUEGO and the page count them, at most TUEGO's 92. */
export function salesSyncRange(days: number, today = new Date()): DateRange {
  const end = new Date(`${dubaiDate(today)}T00:00:00Z`);
  const start = new Date(end);
  start.setUTCDate(end.getUTCDate() - Math.min(Math.max(days, 0), 91));
  return { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) };
}

/**
 * Pulls the brand's Sales numbers for `range` from TUEGO and stores one row per outreach per day in sales_line_days,
 * replacing a row pulled before (re-pulling a day overwrites it). Recorded as a sales_sync job; the key is never logged.
 */
export async function syncTuegoSales(db: Db, brand: BrandId, range: DateRange, trigger: JobTrigger, actor?: string, fetcher: typeof fetch = fetch): Promise<JobRecord> {
  const [job] = await db
    .insert(jobs)
    .values({ kind: "sales_sync", status: "running", trigger, params: { source: "tuego_sales", range }, startedAt: new Date().toISOString(), createdBy: actor ?? null })
    .returning();
  const finish = async (status: "succeeded" | "failed" | "skipped", result: unknown, error: string | null) => {
    const [row] = await db.update(jobs).set({ status, result, error, finishedAt: new Date().toISOString() }).where(eq(jobs.id, job!.id)).returning();
    return row as JobRecord;
  };
  const { url, key } = tuegoSalesSettings(brand);
  const prefix = brandById(brand).envPrefix;
  if (!url || !key) return finish("skipped", null, `${prefix}TUEGO_SALES_NUMBERS_URL or ${prefix}TUEGO_SALES_NUMBERS_KEY is not set`);
  try {
    const target = new URL(url);
    if (target.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(target.hostname)) return finish("failed", null, "TUEGO's numbers address must use https");
    target.searchParams.set("from", range.from);
    target.searchParams.set("to", range.to);
    const res = await fetcher(target, { headers: { "X-Numbers-Key": key, Accept: "application/json" }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(30_000) });
    if (!res.ok) return finish("failed", null, REFUSED[res.status] ?? `TUEGO answered ${res.status}`);
    const parsed = answer.safeParse(await res.json());
    if (!parsed.success) return finish("failed", null, `TUEGO's answer is not in the expected shape: ${parsed.error.issues[0]?.path.join(".") ?? ""} ${parsed.error.issues[0]?.message ?? ""}`.trim());
    const now = new Date().toISOString();
    const rows = parsed.data.days.map((d) => ({
      date: d.date,
      outreachId: d.outreach_id,
      outreachName: d.outreach_name,
      lineOrder: lineOrderFromName(d.outreach_name),
      leads: d.leads,
      drafts: d.drafts,
      sent: d.sent,
      replies: d.replies,
      origins: d.origins.filter((o) => o.utm_source || o.utm_medium || o.utm_campaign || o.utm_content).map((o) => ({ utmSource: o.utm_source, utmMedium: o.utm_medium, utmCampaign: o.utm_campaign, utmContent: o.utm_content, leads: o.leads })),
      qualified: d.qualified,
      walkthroughs: d.walkthroughs,
      verifications: d.verifications,
      credits: d.credits,
      isSample: false,
      receivedAt: now,
    }));
    const latest = (c: string) => sql.raw(`excluded."${c}"`);
    const set = {
      outreachName: latest("outreach_name"),
      lineOrder: latest("line_order"),
      leads: latest("leads"),
      drafts: latest("drafts"),
      sent: latest("sent"),
      replies: latest("replies"),
      origins: latest("origins"),
      qualified: latest("qualified"),
      walkthroughs: latest("walkthroughs"),
      verifications: latest("verifications"),
      credits: latest("credits"),
      isSample: false,
      receivedAt: now,
    };
    await db.transaction(async (tx) => {
      for (let i = 0; i < rows.length; i += 500) {
        await tx.insert(salesLineDays).values(rows.slice(i, i + 500)).onConflictDoUpdate({ target: [salesLineDays.date, salesLineDays.outreachId], set });
      }
    });
    return finish("succeeded", { source: "tuego_sales", range, timeZone: parsed.data.time_zone, rows: rows.length, outreaches: new Set(rows.map((r) => r.outreachId)).size }, null);
  } catch (err) {
    return finish("failed", null, (err instanceof Error ? err.message : String(err)).slice(0, 2000));
  }
}
