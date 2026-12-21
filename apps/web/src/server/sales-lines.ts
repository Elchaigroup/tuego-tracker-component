import { and, gte, lte } from "drizzle-orm";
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
export type ReplySort = (typeof REPLY_SORTS)[number];

export const REPLY_SORT_LABELS: Record<ReplySort, string> = {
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

/** A sort the page does not know (TUEGO added one) counts as "other", so every reply shows in a column. */
export const replySort = (sort: string): ReplySort => ((REPLY_SORTS as readonly string[]).includes(sort) ? (sort as ReplySort) : "other");

/** The display order of a line: n for "NFC n · …", null for any other name (listed after, by name). */
export function lineOrderFromName(name: string): number | null {
  const m = /^NFC\s+(\d+)\b/i.exec(name.trim());
  return m ? Number(m[1]) : null;
}

export interface SalesLine {
  outreachId: string;
  name: string;
  order: number | null;
  leads: number;
  drafts: number;
  sent: number;
  replies: Partial<Record<ReplySort, number>>;
  repliesTotal: number;
  qualified: number;
  walkthroughs: number;
  verifications: number;
  credits: number;
  /** Apollo credits per qualified dealer; null when no dealer qualified. */
  creditsPerQualified: number | null;
  origins: SalesLineOrigin[];
}

/** Each NFC Sales line's counts over the days of `range`, "NFC 1" first, and whether any day is sample data. */
export async function salesLines(db: Db, range: DateRange): Promise<{ lines: SalesLine[]; hasSampleData: boolean }> {
  const rows = await db
    .select()
    .from(salesLineDays)
    .where(and(gte(salesLineDays.date, range.from), lte(salesLineDays.date, range.to)));
  rows.sort((a, b) => a.date.localeCompare(b.date));
  // Once TUEGO's own numbers are in the range, sample rows are left out, so no line shows twice.
  const shown = rows.some((r) => !r.isSample) ? rows.filter((r) => !r.isSample) : rows;
  const byLine = new Map<string, SalesLine>();
  for (const r of shown) {
    let l = byLine.get(r.outreachId);
    if (!l) {
      l = { outreachId: r.outreachId, name: r.outreachName, order: r.lineOrder, leads: 0, drafts: 0, sent: 0, replies: {}, repliesTotal: 0, qualified: 0, walkthroughs: 0, verifications: 0, credits: 0, creditsPerQualified: null, origins: [] };
      byLine.set(r.outreachId, l);
    }
    // The latest day's name and order.
    l.name = r.outreachName;
    l.order = r.lineOrder;
    l.leads += r.leads;
    l.drafts += r.drafts;
    l.sent += r.sent;
    l.qualified += r.qualified;
    l.walkthroughs += r.walkthroughs;
    l.verifications += r.verifications;
    l.credits += r.credits;
    for (const [raw, n] of Object.entries(r.replies)) {
      const sort = replySort(raw);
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
  const utms = (o: SalesLineOrigin) => [o.utmSource, o.utmMedium, o.utmCampaign, o.utmContent].join("\u0000");
  const lines = [...byLine.values()];
  for (const l of lines) {
    l.creditsPerQualified = l.qualified > 0 ? l.credits / l.qualified : null;
    // Most leads first; equal counts by their UTMs, so the order never depends on the days' order.
    l.origins.sort((a, b) => b.leads - a.leads || utms(a).localeCompare(utms(b)));
  }
  lines.sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity) || a.name.localeCompare(b.name) || a.outreachId.localeCompare(b.outreachId));
  return { lines, hasSampleData: shown.some((r) => r.isSample) };
}

export type SalesTotals = Pick<SalesLine, "leads" | "drafts" | "sent" | "repliesTotal" | "qualified" | "walkthroughs" | "verifications" | "credits" | "creditsPerQualified">;

/** The page's Total row: every line added up; credits per qualified dealer over all lines. */
export function salesTotals(lines: readonly SalesLine[]): SalesTotals {
  const sum = (k: keyof Omit<SalesTotals, "creditsPerQualified">) => lines.reduce((n, l) => n + l[k], 0);
  const qualified = sum("qualified");
  const credits = sum("credits");
  return {
    leads: sum("leads"),
    drafts: sum("drafts"),
    sent: sum("sent"),
    repliesTotal: sum("repliesTotal"),
    qualified,
    walkthroughs: sum("walkthroughs"),
    verifications: sum("verifications"),
    credits,
    creditsPerQualified: qualified > 0 ? credits / qualified : null,
  };
}

/** Credits per qualified dealer as the page shows it: one decimal, "—" when no dealer qualified. */
export const formatPerQualified = (v: number | null): string => (v == null ? "—" : new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(v));
