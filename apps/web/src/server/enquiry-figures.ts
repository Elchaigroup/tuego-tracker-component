import { and, asc, eq, gte, lt } from "drizzle-orm";
import type { Db } from "@/db/client";
import { enquiries } from "@/db/schema";
import { dubaiDate, dubaiDayEnd, dubaiDayStart } from "./report-calendar";

/** The most days one request may ask for. */
export const FIGURE_DAYS = 92;

/**
 * Each enquiry of the period as a figure: its day, its ad tags and how it went, for a report that counts them.
 * Nothing in it says who enquired. `contact` is the contact's random id, so one person's enquiries count once.
 * Counted as Paid ads counts them (Dubai days, no spam or tests), without sample rows.
 */
export async function enquiryFigures(db: Db, range: { from: string; to: string }) {
  const rows = await db
    .select({
      id: enquiries.id,
      submittedAt: enquiries.submittedAt,
      contact: enquiries.contactId,
      utm_source: enquiries.utmSource,
      utm_medium: enquiries.utmMedium,
      utm_campaign: enquiries.utmCampaign,
      utm_content: enquiries.utmContent,
      status: enquiries.status,
      walkthrough_held: enquiries.walkthroughHeld,
    })
    .from(enquiries)
    .where(
      and(
        eq(enquiries.isSpam, false),
        eq(enquiries.isTest, false),
        eq(enquiries.isSample, false),
        gte(enquiries.submittedAt, dubaiDayStart(range.from)),
        lt(enquiries.submittedAt, dubaiDayEnd(range.to)),
      ),
    )
    .orderBy(asc(enquiries.submittedAt), asc(enquiries.id));
  return rows.map(({ submittedAt, status, ...row }) => ({
    ...row,
    day: dubaiDate(new Date(submittedAt)),
    qualified: status === "qualified",
  }));
}
