import { and, eq, gte, lt, notExists, sql } from "drizzle-orm";
import type { BuyerRequestCountPayload, DateRange, ReportingRecordResponse } from "@tuego/core";
import type { Db } from "@/db/client";
import { enquiries, reportingRecords, sites } from "@/db/schema";
import { dubaiDayEnd, dubaiDayStart, REPORT_TIME_ZONE } from "./report-calendar";

// NFC's minimum buyer-request records (docs/ingest-contract.md, "NFC buyer-request record"). They hold no contact and
// live in their own table, so the enquiry list, contacts, repeat-contact logic, follow-up and the team API never see
// them. Reports count them as enquiries with the contact withheld.

type Site = Pick<typeof sites.$inferSelect, "id">;
type Row = typeof reportingRecords.$inferSelect;

export type StoreRecordResult =
  | { outcome: "created" | "replayed" | "status_updated"; result: ReportingRecordResponse }
  /** A field other than `status` differs from the stored record. Nothing was changed. */
  | { outcome: "conflict"; fields: string[] };

const answer = (row: Pick<Row, "submissionId" | "status" | "isTest">): ReportingRecordResponse => ({
  submission_id: row.submissionId,
  status: row.status,
  test: row.isTest,
});

/**
 * Store one record. Idempotent on (site, submission_id).
 *
 * A later delivery of the same request may change `status` alone, from `waiting` to a decision or between
 * decisions; a `waiting` that arrives after a decision is an older delivery and changes nothing. Any other field that
 * differs (date, language, UTMs, test flag) refuses the delivery as a conflict, so a sender fault is seen, not
 * silently kept or overwritten.
 */
export async function storeReportingRecord(
  db: Db,
  site: Site,
  p: BuyerRequestCountPayload,
  meta: { isTest?: boolean; now?: Date } = {},
): Promise<StoreRecordResult> {
  const now = (meta.now ?? new Date()).toISOString();
  // A preview origin's traffic is test traffic, whatever the sender says.
  const isTest = p.is_test || meta.isTest === true;
  const values = {
    siteId: site.id,
    submissionId: p.submission_id,
    form: p.form,
    submittedAt: new Date(p.submitted_at).toISOString(),
    pageLanguage: p.page_language,
    status: p.status,
    utmSource: p.attribution.utm_source,
    utmMedium: p.attribution.utm_medium,
    utmCampaign: p.attribution.utm_campaign,
    utmContent: p.attribution.utm_content,
    isTest,
  };
  const [inserted] = await db
    .insert(reportingRecords)
    .values({ ...values, createdAt: now, updatedAt: now })
    .onConflictDoNothing({ target: [reportingRecords.siteId, reportingRecords.submissionId] })
    .returning();
  if (inserted) return { outcome: "created", result: answer(inserted) };

  const [found] = await db
    .select({
      row: reportingRecords,
      // Compared in the database: it returns its own time format, and the sender may use any offset.
      sameTime: sql<boolean>`${reportingRecords.submittedAt} = ${values.submittedAt}::timestamptz`,
    })
    .from(reportingRecords)
    .where(and(eq(reportingRecords.siteId, site.id), eq(reportingRecords.submissionId, p.submission_id)))
    .limit(1);
  if (!found) throw new Error("Reporting record vanished after a conflict");
  const stored = found.row;

  const changed = [
    found.sameTime ? null : "submitted_at",
    stored.pageLanguage !== values.pageLanguage ? "page_language" : null,
    stored.utmSource !== values.utmSource ? "attribution.utm_source" : null,
    stored.utmMedium !== values.utmMedium ? "attribution.utm_medium" : null,
    stored.utmCampaign !== values.utmCampaign ? "attribution.utm_campaign" : null,
    stored.utmContent !== values.utmContent ? "attribution.utm_content" : null,
    stored.isTest !== values.isTest ? "is_test" : null,
  ].filter((f): f is string => f !== null);
  if (changed.length > 0) return { outcome: "conflict", fields: changed };

  const stale = stored.status !== "waiting" && p.status === "waiting";
  if (stored.status === p.status || stale) return { outcome: "replayed", result: answer(stored) };

  const [updated] = await db
    .update(reportingRecords)
    .set({ status: p.status, updatedAt: now })
    .where(eq(reportingRecords.id, stored.id))
    .returning();
  return { outcome: "status_updated", result: answer(updated ?? stored) };
}

/** A record as reports count it: the day and the four UTMs, nothing else. */
export interface ReportingRecordFact {
  /** The Dubai day it was submitted, YYYY-MM-DD. */
  day: string;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmContent: string | null;
}

/**
 * Records submitted in the range (Dubai days), without test records. A request that also reached the tracker as a
 * full enquiry before those were refused (same site and submission_id) is counted once, as that stored enquiry.
 */
export function loadReportingRecordFacts(db: Db, range: DateRange): Promise<ReportingRecordFact[]> {
  const asEnquiry = db
    .select({ id: enquiries.id })
    .from(enquiries)
    .where(and(eq(enquiries.submissionId, reportingRecords.submissionId), eq(enquiries.siteId, reportingRecords.siteId)));
  return db
    .select({
      day: sql<string>`to_char(${reportingRecords.submittedAt} at time zone ${REPORT_TIME_ZONE}, 'YYYY-MM-DD')`,
      utmSource: reportingRecords.utmSource,
      utmMedium: reportingRecords.utmMedium,
      utmCampaign: reportingRecords.utmCampaign,
      utmContent: reportingRecords.utmContent,
    })
    .from(reportingRecords)
    .where(
      and(
        eq(reportingRecords.isTest, false),
        gte(reportingRecords.submittedAt, dubaiDayStart(range.from)),
        lt(reportingRecords.submittedAt, dubaiDayEnd(range.to)),
        notExists(asEnquiry),
      ),
    );
}
