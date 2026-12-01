import { translatorFor } from "@tuego/ui";
import { getDb } from "@/db/client";
import { getBrandId } from "@/lib/brand";
import { brandById } from "@/lib/brands";
import { currentUser } from "@/lib/session";
import { parseReportParams } from "@/lib/report-access";
import { loadReportData } from "@/server/report-data";
import { lastDays } from "@/server/reporting";
import { buildWorkbook } from "@/server/report-xlsx";

export const dynamic = "force-dynamic";

/** GET /api/export/xlsx?from=YYYY-MM-DD&to=YYYY-MM-DD&lang=en|it — every number in the report as an Excel workbook. */
export async function GET(req: Request) {
  if (!(await currentUser())) return new Response("Sign in to export reports.", { status: 401 });
  const { range, lang } = parseReportParams(Object.fromEntries(new URL(req.url).searchParams), () => lastDays(30));
  const brand = await getBrandId();
  const data = await loadReportData(getDb(brand), range, brand);
  const xlsx = await buildWorkbook(data, translatorFor(lang), lang, brandById(brand).name);
  return new Response(new Uint8Array(xlsx), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${brandById(brand).short}-campaign-data_${range.from}_${range.to}_${lang}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
