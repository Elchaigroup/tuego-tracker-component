import { trailingRange, type DateRange } from "@tuego/core";
import type { BrandId } from "../lib/brands";
import { dubaiDate } from "./report-calendar";

/** NFC reports on the Dubai calendar. Keep the same number of full days plus today.
 * The UTC midnight below carries a calendar date for trailingRange, not a job timestamp.
 */
export function syncRange(brand: BrandId, days: number, now = new Date()): DateRange {
  const today = brand === "nfc" ? new Date(`${dubaiDate(now)}T00:00:00Z`) : now;
  return trailingRange(days, today);
}
