import type { DateRange, RecruitingOpening, RecruitingRow } from "@tuego/core";
import { z } from "zod";
import { brandEnv } from "@/lib/brands";

// The only thing the tracker reads from TUEGO's HR Work Floor: counts by opening and campaign tags.
// No name, email, CV, answer, transcript or score is in the report, and test records are already left out.

const count = z.number().int().nonnegative();
const tag = z.string().nullable();
const reportSchema = z.object({
  from: z.string(),
  to: z.string(),
  timeZone: z.literal("Asia/Dubai"),
  openings: z.array(z.object({ id: z.string(), slug: z.string(), title: z.string(), open: z.boolean() })),
  rows: z.array(
    z
      .object({ openingId: z.string(), utmSource: tag, utmMedium: tag, utmCampaign: tag, utmContent: tag, applications: count, shortlisted: count, interviewsHeld: count })
      .refine((r) => r.shortlisted <= r.applications && r.interviewsHeld <= r.applications, "more shortlisted or interviewed than applied"),
  ),
});

export type RecruitingFigures = { openings: RecruitingOpening[]; rows: RecruitingRow[] };

/** Null when the report is not configured or TUEGO cannot be read: the page says so, it never shows zeros as fact. */
export async function loadRecruitingFigures(range: DateRange): Promise<RecruitingFigures | null> {
  const endpoint = brandEnv("recruiting", "REPORT_URL");
  const token = brandEnv("recruiting", "REPORT_TOKEN");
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
    return { openings: parsed.data.openings, rows: parsed.data.rows };
  } catch {
    return null;
  }
}
