import type { Locale, Translate } from "@tuego/ui";

/**
 * "Export" menu for the period on screen: the full report as a PDF, every number as an Excel workbook, or the
 * report in the browser. The language is chosen here, so a report can be exported in Italian while browsing in English.
 */
export function ExportMenu({ range, locale, t }: { range: { from: string; to: string }; locale: Locale; t: Translate }) {
  return (
    <details className="export-menu">
      <summary className="tt-button tt-button-ghost">{t("Export")}</summary>
      <form method="get" action="/api/export/pdf" className="export-panel">
        <input type="hidden" name="from" value={range.from} />
        <input type="hidden" name="to" value={range.to} />
        <label>
          {t("Report language")}
          <select name="lang" defaultValue={locale}>
            <option value="en">English</option>
            <option value="it">Italiano</option>
          </select>
        </label>
        <button className="tt-button" type="submit" formAction="/api/export/pdf">
          {t("PDF report")}
        </button>
        <button className="tt-button tt-button-ghost" type="submit" formAction="/api/export/xlsx">
          {t("Excel workbook (every number)")}
        </button>
        <button className="tt-button tt-button-ghost" type="submit" formAction="/report" formTarget="_blank">
          {t("Open report in browser")}
        </button>
        <p className="export-note">{t("For {from} to {to}. Aggregates only: no names, emails or phone numbers.", { from: range.from, to: range.to })}</p>
      </form>
    </details>
  );
}
