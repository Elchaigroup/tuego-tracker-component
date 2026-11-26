import type { DateRange } from "@tuego/core";
import type { Locale } from "@tuego/ui";
import { validReportToken } from "./report-token";
import { requireUser } from "./session";

export { parseReportParams, reportToken, validReportToken } from "./report-token";

/** Allow the report page for a signed-in reviewer or for a valid token from the PDF route. */
export async function authorizeReport(range: DateRange, lang: Locale, exp?: string, token?: string): Promise<void> {
  if (validReportToken(range, lang, exp, token)) return;
  await requireUser();
}
