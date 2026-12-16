import { and, asc, gte, lte } from "drizzle-orm";
import type { DateRange } from "@tuego/core";
import type { Db } from "@/db/client";
import { salesLineDays, type SalesLineOrigin } from "@/db/schema";

/** How TUEGO Sales sorts a reply (its `sorted_as`), in the order the page lists them; "unsorted" is a reply not sorted yet. */
export const REPLY_SORTS = [
  "interested",
  "question",
  "car_to_assess",
  "selling_a_car",
  "buyer",
  "not_now",
  "wrong_person",
  "out_of_office",
  "stop",
  "other",
  "unsorted",
] as const;

export const REPLY_SORT_LABELS: Record<(typeof REPLY_SORTS)[number], string> = {
  interested: "Interested",
  question: "Question",
  car_to_assess: "Has a car to assess now",
  selling_a_car: "Wants to sell the car to NFC",
  buyer: "Is a buyer",
  not_now: "Not now",
  wrong_person: "Wrong person",
  out_of_office: "Out of office",
  stop: "Asked to stop",
  other: "Other",
  unsorted: "Not sorted yet",
};

export interface SalesLine {
  line: number;
  name: string;
  leads: number;
  drafts: number;
  sent: number;
  replies: Record<string, number>;
  repliesTotal: number;
  origins: SalesLineOrigin[];
}

/** Each NFC Sales line's counts over the days of `range`, lowest line first, and whether any day is sample data. */
export async function salesLines(db: Db, range: DateRange): Promise<{ lines: SalesLine[]; hasSampleData: boolean }> {
  const rows = await db
    .select()
    .from(salesLineDays)
    .where(and(gte(salesLineDays.date, range.from), lte(salesLineDays.date, range.to)))
    .orderBy(asc(salesLineDays.line), asc(salesLineDays.date));
  const byLine = new Map<number, SalesLine>();
  for (const r of rows) {
    let l = byLine.get(r.line);
    if (!l) {
      l = { line: r.line, name: r.lineName, leads: 0, drafts: 0, sent: 0, replies: {}, repliesTotal: 0, origins: [] };
      byLine.set(r.line, l);
    }
    l.name = r.lineName; // the latest day's name
    l.leads += r.leads;
    l.drafts += r.drafts;
    l.sent += r.sent;
    for (const [sort, n] of Object.entries(r.replies)) {
      l.replies[sort] = (l.replies[sort] ?? 0) + n;
      l.repliesTotal += n;
    }
    for (const o of r.origins) {
      const same = l.origins.find(
        (x) => x.utmSource === o.utmSource && x.utmMedium === o.utmMedium && x.utmCampaign === o.utmCampaign && x.utmContent === o.utmContent,
      );
      if (same) same.leads += o.leads;
      else l.origins.push({ ...o });
    }
  }
  const lines = [...byLine.values()];
  for (const l of lines) l.origins.sort((a, b) => b.leads - a.leads);
  return { lines, hasSampleData: rows.some((r) => r.isSample) };
}
