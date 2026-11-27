import { getBrandId } from "@/lib/brand";
import { brandById } from "@/lib/brands";
import { currentUser } from "@/lib/session";
import { parseReportParams, reportToken } from "@/lib/report-access";
import { lastDays } from "@/server/reporting";
import { PdfBusyError, printToPdf } from "@/server/pdf";

export const dynamic = "force-dynamic";

/** GET /api/export/pdf?from=YYYY-MM-DD&to=YYYY-MM-DD&lang=en|it — the full campaign report as a PDF download. */
export async function GET(req: Request) {
  if (!(await currentUser())) return new Response("Sign in to export reports.", { status: 401 });
  const params = Object.fromEntries(new URL(req.url).searchParams);
  const { range, lang } = parseReportParams(params, () => lastDays(30));
  const brand = await getBrandId();
  const { exp, token } = reportToken(range, lang, Date.now(), brand);
  // The browser on the server loads the report from this app directly, with a short-lived signed link.
  const base = process.env.APP_INTERNAL_URL ?? `http://127.0.0.1:${process.env.PORT ?? 3210}`;
  const url = `${base}/report?${new URLSearchParams({ from: range.from, to: range.to, lang, brand, exp, token })}`;
  try {
    const pdf = await printToPdf(url);
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${brandById(brand).short}-campaign-report_${range.from}_${range.to}_${lang}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    if (err instanceof PdfBusyError) return new Response(err.message, { status: 429, headers: { "Retry-After": "10" } });
    console.error("PDF export failed:", err);
    return new Response("The PDF could not be generated. Try again, or open the report and save it as PDF from the browser.", { status: 500 });
  }
}
