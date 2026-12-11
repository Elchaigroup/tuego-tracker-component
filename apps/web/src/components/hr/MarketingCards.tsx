import Link from "next/link";
import { formatInt, pctChange, type Locale, type Translate } from "@tuego/ui";
import type { DailySeries } from "@/server/reporting";
import { Card, Chip, DotNumber, HrIcon, LineChart } from "./ui";

const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
const pct = (n: number, of: number) => (of ? Math.round((n / of) * 100) : 0);

/** Adds days up into at most `max` equal steps, counted back from the latest day, so a long period stays readable. */
export function steps(v: number[], max = 10): number[] {
  const size = Math.max(1, Math.ceil(v.length / max));
  const out: number[] = [];
  for (let end = v.length; end > 0; end -= size) out.unshift(sum(v.slice(Math.max(0, end - size), end)));
  return out;
}

const Delta = ({ now, before }: { now: number; before: number }) => {
  const c = pctChange(now, before);
  return c == null ? null : <Chip>{`${c > 0 ? "+" : ""}${Math.round(c * 100)}%`}</Chip>;
};

/** The top of the marketing overview: enquiries, spend, how far the team is with its leads, and the newest lead. */
export function MarketingCards({ series, before, paid, leads, latest, money, locale, t }: {
  series: DailySeries;
  before: DailySeries;
  /** Enquiries matched to a paid campaign, and all of them. */
  paid: { matched: number; all: number };
  leads: { review: number; qualified: number; all: number };
  latest: { id: string; fullName: string; company: string; submittedAt: string } | null;
  money: (n: number) => string;
  locale: Locale;
  t: Translate;
}) {
  const lang = locale === "it" ? "it-IT" : "en-GB";
  const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(lang, { day: "numeric", month: "short", timeZone: "UTC" });
  const first = day(series.dates[0]!);
  const last = day(series.dates.at(-1)!);
  const enq = steps(series.enquiries);
  const spend = steps(series.spend);
  const ends = (n: number) => [{ at: 0, text: first }, { at: n - 1, text: last, strong: true }];
  const total = sum(series.enquiries);
  const spent = sum(series.spend);
  const closed = Math.max(0, leads.all - leads.review - leads.qualified);
  return (
    <div className="hr-grid">
      <Card className="c5">
        <div className="hr-split">
          <div>
            <header className="hr-card-head">
              <span className="hr-ic"><HrIcon name="shield" size={14} /></span>
              <h2>{t("Enquiries")}</h2>
            </header>
            <p className="hr-big">{formatInt(total)} <Delta now={total} before={sum(before.enquiries)} /></p>
            <div className="hr-with-end" style={{ marginTop: 26 }}>
              <LineChart label={`${t("Enquiries")}: ${formatInt(total)}`} now={enq} before={steps(before.enquiries)} labels={ends(enq.length)} end={<DotNumber value={total} />} />
            </div>
          </div>
          <div className="hr-inset">
            <div className="hr-inset-top">
              <header className="hr-card-head">
                <span className="hr-ic"><HrIcon name="mega" size={14} /></span>
                <h2>{t("From ads")}</h2>
              </header>
              <p className="hr-big">{pct(paid.matched, paid.all)}% <Chip>{formatInt(paid.matched)}</Chip></p>
            </div>
            <div className="hr-inset-sub">
              <header className="hr-card-head">
                <span className="hr-ic"><HrIcon name="globe" size={14} /></span>
                <h2>{t("Other sources")}</h2>
              </header>
              <p className="hr-big">{pct(Math.max(0, paid.all - paid.matched), paid.all)}% <Chip>{formatInt(Math.max(0, paid.all - paid.matched))}</Chip></p>
            </div>
          </div>
        </div>
      </Card>

      <Card className="c4" icon="clock" title={t("Spend")} right={`${first} – ${last}`}>
        <p className="hr-big">{money(spent)} <Delta now={spent} before={sum(before.spend)} /></p>
        <p className="hr-mut" style={{ margin: "6px 0 12px" }}>{t("{amount} in the period before", { amount: money(sum(before.spend)) })}</p>
        <LineChart color="#3f6dc0" height={166} label={`${t("Spend")}: ${money(spent)}`} now={spend} before={steps(before.spend)} labels={ends(spend.length)} />
      </Card>

      <Card className="c3" icon="users" title={t("Lead review")}>
        <p className="hr-big">{pct(leads.all - leads.review, leads.all)}% <Chip>{t("reviewed")}</Chip></p>
        <p className="hr-mut" style={{ marginTop: 6 }}>{t("{n} of {total} enquiries looked at", { n: formatInt(leads.all - leads.review), total: formatInt(leads.all) })}</p>
        <div className="hr-bar"><i style={{ width: `${pct(leads.qualified, leads.all)}%` }} /><i style={{ width: `${pct(closed, leads.all)}%` }} /></div>
        <div className="hr-scale"><span>0</span><span>25%</span><span>50%</span><span>75%</span><span>100%</span></div>
        <div className="hr-trio">
          <div><span>{t("Qualified|count")}</span><b style={{ "--c": "#3f6dc0" } as React.CSSProperties}>{formatInt(leads.qualified)}</b></div>
          <div><span>{t("Not qualified")}</span><b style={{ "--c": "#111" } as React.CSSProperties}>{formatInt(closed)}</b></div>
          <div><span>{t("Needs review")}</span><b>{formatInt(leads.review)}</b></div>
        </div>
        {latest && (
          <div className="hr-rows" style={{ marginTop: 18 }}>
            <Link href={`/enquiries/${latest.id}`} className="hr-rowi">
              <span style={{ flex: 1, minWidth: 0 }}>{latest.fullName}<small>{latest.company}</small></span>
              <HrIcon name="arrow" size={14} />
            </Link>
          </div>
        )}
      </Card>
    </div>
  );
}
