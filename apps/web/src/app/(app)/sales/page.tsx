import Link from "next/link";
import { notFound } from "next/navigation";
import { formatInt } from "@tuego/ui";
import { brandDb } from "@/lib/brand";
import { getT } from "@/lib/i18n";
import { requireUser } from "@/lib/session";
import { lastDays } from "@/server/reporting";
import { REPLY_SORT_LABELS, REPLY_SORTS, salesLines } from "@/server/sales-lines";

export async function generateMetadata() {
  const { t } = await getT();
  return { title: t("Sales") };
}

const PRESETS = [7, 30, 90] as const;

/** What NFC's executive approver asked the tracker to show that TUEGO Sales does not record yet. */
const NOT_RECORDED = [
  ["Qualified dealers", "TUEGO Sales does not mark a lead qualified yet."],
  ["Walkthroughs booked", "TUEGO Sales does not record a walkthrough yet; a reply sorted “Has a car to assess now” goes to a person to arrange one."],
  ["Business verifications started", "No system records a dealer's business verification yet."],
  ["Cost per qualified dealer", "Needs qualified dealers and a cost per line, neither recorded yet."],
] as const;

/** The NFC criterion for a qualified dealer (executive approver, 15 Dec 2026). */
const CHECKLIST = [
  "A UAE premium or collector car dealership.",
  "A relevant commercial contact at the dealership.",
  "An ageing car or an expiring local offer raises priority, but is not required.",
] as const;

/** NFC's Sales lines: per line, leads, drafts, sends and replies by category, with the leads' line of origin. NFC only. */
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
  const total = (pick: (l: (typeof lines)[number]) => number) => formatInt(lines.reduce((n, l) => n + pick(l), 0));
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
          <p className="tt-empty">{t("No Sales figures in this period. TUEGO Sales sends them once its feed is connected.")}</p>
        ) : (
          <div className="tt-table-wrap">
            <table className="tt-table tt-num-table">
              <thead>
                <tr>
                  <th>{t("Line")}</th>
                  <th>{t("Leads")}</th>
                  <th>{t("Drafts")}</th>
                  <th>{t("Sent by a person")}</th>
                  <th>{t("Replies")}</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.line}>
                    <td>{l.name}</td>
                    <td>{formatInt(l.leads)}</td>
                    <td>{formatInt(l.drafts)}</td>
                    <td>{formatInt(l.sent)}</td>
                    <td>{formatInt(l.repliesTotal)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th>{t("Total")}</th>
                  <th>{total((l) => l.leads)}</th>
                  <th>{total((l) => l.drafts)}</th>
                  <th>{total((l) => l.sent)}</th>
                  <th>{total((l) => l.repliesTotal)}</th>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        <p className="tt-sub">
          {t("Leads: companies a search or list found, or applications kept, for the line. Drafts: first emails placed in the mailbox. Sent by a person: those a person sent.")}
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
                  <tr key={l.line}>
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
                    <tr key={`${l.line}|${o.utmSource}|${o.utmMedium}|${o.utmCampaign}|${o.utmContent}`}>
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
        <h3 className="tt-h3">{t("Not recorded yet")}</h3>
        <ul>
          {NOT_RECORDED.map(([name, why]) => (
            <li key={name}>
              <strong>{t(name)}</strong>: {t(why)}
            </li>
          ))}
        </ul>
      </section>

      <section className="tt-card">
        <h3 className="tt-h3">{t("NFC checklist")}</h3>
        <p className="tt-sub">{t("What makes a qualified dealer:")}</p>
        <ul className="tt-checklist">
          {CHECKLIST.map((item) => (
            <li key={item}>{t(item)}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
