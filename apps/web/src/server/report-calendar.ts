import { sql } from "drizzle-orm";

export const REPORT_TIME_ZONE = "Asia/Dubai";

export const dubaiDayStart = (day: string) => sql`(${day}::date::timestamp at time zone ${REPORT_TIME_ZONE})`;
export const dubaiDayEnd = (day: string) => sql`((${day}::date + 1)::timestamp at time zone ${REPORT_TIME_ZONE})`;

const calendar = new Intl.DateTimeFormat("en-GB", {
  timeZone: REPORT_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
});

export function dubaiDate(timestamp: Date): string {
  const parts = calendar.formatToParts(timestamp);
  return ["year", "month", "day"].map((type) => parts.find((part) => part.type === type)!.value).join("-");
}
