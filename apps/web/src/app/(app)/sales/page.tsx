import Link from "next/link";
import { notFound } from "next/navigation";
import { formatInt, NFC_QUALIFICATION } from "@tuego/ui";
import { brandDb } from "@/lib/brand";
import { getT } from "@/lib/i18n";
import { requireUser } from "@/lib/session";
import { lastDays } from "@/server/reporting";
import { formatPerQualified, REPLY_SORT_LABELS, REPLY_SORTS, salesLines, salesTotals } from "@/server/sales-lines";

export async function generateMetadata() {
  const { t } = await getT();
  return { title: t("Sales") };
}

const PRESETS = [7, 30, 90] as const;

/** Per line: the counts TUEGO sends, in the order the table shows them. */
const COLUMNS = [
  ["leads", "Leads"],
  ["drafts", "Drafts"],
  ["sent", "Sent by a person"],
  ["repliesTotal", "Replies"],
  ["qualified", "Qualified dealers"],
  ["walkthroughs", "Walkthroughs held"],
  ["verifications", "Business verifications started"],
  ["credits", "Apollo credits"],
] as const;

/** NFC's Sales lines, pulled from TUEGO: per line, leads to verifications, Apollo credits per qualified dealer, replies by category and the leads' line of origin. NFC only. */
export default async function SalesPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  await requireUser();
  const { brandId, db } = await brandDb();
  if (brandId !== "nfc") notFound();
  const { t } = await getT();
  const sp = await searchParams;
  const days = PRESETS.find((d) => String(d) === sp.days) ?? 30;
  const range = lastDays(days);
  const { lines, hasSampleData } = await salesLines(db, range);
  const sorts = REPLY_SORTS.filter((s) => lines.some((l) => l.replies[s]));
  const totals = salesTotals(lines);
  const [sampleBefore, sampleAfter] = t("This period includes synthetic records from the seed script. Run {cmd} to remove them.").split("{cmd}");

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>{t("Sales")}</h1>
          <p className="muted">{t("NFC's Sales lines in TUEGO, {from} – {to}. Days are the organisation's own.", { from: range.from, to: range.to })}</p>
        </div>
        <div className="page-tools">
          <nav className="chips" aria-label={t("Period")}>
            {PRESETS.map((d) => (
              <Link key={d} href={`/sales?days=${d}`} aria-current={d === days ? "true" : undefined}>
                {t("{n}D", { n: d })}
              </Link>
            ))}
          </nav>
        </div>
      </div>

      {hasSampleData && (
        <p className="banner">
          <strong>{t("Sample data.")}</strong> {sampleBefore}
          <code>pnpm db:seed --clear</code>
          {sampleAfter}
        </p>
      )}

      <section className="tt-card">
        <h3 className="tt-h3">{t("Lines")}</h3>
        {lines.length === 0 ? (
          <p className="tt-empty">{t("No Sales figures in this period. The tracker pulls them from TUEGO at every sync once the TUEGO Sales connection is set.")}</p>
        ) : (
          <div className="tt-table-wrap">
            <table className="tt-table tt-num-table">
              <thead>
                <tr>
                  <th>{t("Line")}</th>
                  {COLUMNS.map(([k, label]) => (
                    <th key={k}>{t(label)}</th>
                  ))}
                  <th>{t("Apollo credits per qualified dealer")}</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.outreachId}>
                    <td>{l.name}</td>
                    {COLUMNS.map(([k]) => (
                      <td key={k}>{formatInt(l[k])}</td>
                    ))}
                    <td>{formatPerQualified(l.creditsPerQualified)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th>{t("Total")}</th>
                  {COLUMNS.map(([k]) => (
                    <th key={k}>{formatInt(totals[k])}</th>
                  ))}
                  <th>{formatPerQualified(totals.creditsPerQualified)}</th>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        <p className="tt-sub">
          {t("Leads: companies a search or list found, or applications kept, for the line. Drafts: first emails placed in the mailbox. Sent by a person: those a person sent. Qualified dealers meet NFC's checklist below. Apollo credits per qualified dealer: the line's Apollo credits divided by its qualified dealers (— when none qualified).")}
        </p>
      </section>

      <section className="tt-card">
        <h3 className="tt-h3">{t("Replies by category")}</h3>
        {sorts.length === 0 ? (
          <p className="tt-empty">{t("No replies in this period.")}</p>
        ) : (
          <div className="tt-table-wrap">
            <table className="tt-table tt-num-table">
              <thead>
                <tr>
                  <th>{t("Line")}</th>
                  {sorts.map((s) => (
                    <th key={s}>{t(REPLY_SORT_LABELS[s])}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.outreachId}>
                    <td>{l.name}</td>
                    {sorts.map((s) => (
                      <td key={s}>{formatInt(l.replies[s] ?? 0)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="tt-card">
        <h3 className="tt-h3">{t("Line of origin")}</h3>
        {lines.every((l) => l.origins.length === 0) ? (
          <p className="tt-empty">{t("No leads with UTMs in this period.")}</p>
        ) : (
          <div className="tt-table-wrap">
            <table className="tt-table">
              <thead>
                <tr>
                  <th>{t("Line")}</th>
                  <th>utm_source</th>
                  <th>utm_medium</th>
                  <th>utm_campaign</th>
                  <th>utm_content</th>
                  <th>{t("Leads")}</th>
                </tr>
              </thead>
              <tbody>
                {lines.flatMap((l) =>
                  l.origins.map((o) => (
                    <tr key={`${l.outreachId}|${o.utmSource}|${o.utmMedium}|${o.utmCampaign}|${o.utmContent}`}>
                      <td>{l.name}</td>
                      <td>{o.utmSource || "–"}</td>
                      <td>{o.utmMedium || "–"}</td>
                      <td>{o.utmCampaign || "–"}</td>
                      <td>{o.utmContent || "–"}</td>
                      <td>{formatInt(o.leads)}</td>
                    </tr>
                  )),
                )}
              </tbody>
            </table>
          </div>
        )}
        <p className="tt-sub">{t("Every lead belongs to the line it came from. Dealer applications (line 2) carry the UTMs of the campaign they came from; leads a search or list found carry none.")}</p>
      </section>

      <section className="tt-card">
        <h3 className="tt-h3">{t("NFC checklist")}</h3>
        <p className="tt-sub">{t("What makes a qualified dealer:")}</p>
        <ul className="tt-checklist">
          {NFC_QUALIFICATION.checklist.map((item) => (
            <li key={item}>{t(item)}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
