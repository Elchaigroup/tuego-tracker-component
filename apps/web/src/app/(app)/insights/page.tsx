import Link from "next/link";
import { after } from "next/server";
import type { ReactNode } from "react";
import { type Locale, type Translate } from "@tuego/ui";
import { commercialBrandDb } from "@/lib/brand";
import { getT } from "@/lib/i18n";
import { requireUser } from "@/lib/session";
import { agentConfigured } from "@/server/agent/engine";
import { getAnalysis, listAnalyses, type AnalystReport, type CriticReview } from "@/server/agent/analyst";
import { isTranslating, runIn, translateRun } from "@/server/agent/translate";
import { AutoRefresh } from "@/components/agent/AutoRefresh";
import { SubmitButton } from "@/components/agent/SubmitButton";
import { agentErrorText, costEstimate } from "@/components/agent/agent-text";
import { runAnalysisAction } from "./actions";

export async function generateMetadata() {
  const { t } = await getT();
  return { title: t("Insights") };
}

type Rec = AnalystReport["recommendations"][number];
type Verdict = CriticReview["items"][number];
type Level = "high" | "medium" | "low";

const HEALTH = {
  good: { label: "Good", cls: "ins-health-good" },
  watch: { label: "Watch", cls: "ins-health-watch" },
  poor: { label: "Poor", cls: "ins-health-poor" },
  insufficient_data: { label: "Too little data", cls: "" },
} as const;
const VERDICT = {
  keep: { label: "Confirmed by the Critic", cls: "ins-verdict-keep" },
  revise: { label: "Revised by the Critic", cls: "ins-verdict-revise" },
  drop: { label: "Dropped by the Critic", cls: "ins-verdict-drop" },
} as const;
const LEVEL: Record<Level, string> = { high: "High", medium: "Medium", low: "Low" };
const ERRORS: Record<string, string> = {
  not_configured: "The Claude API key is not set on the server.",
  busy: "An analysis is already running. It appears below when done.",
  daily_limit: "Today's analysis limit is reached (a spending guard). Try again tomorrow.",
};

const dayFmt = (locale: Locale) => (d: string) =>
  new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString(locale === "it" ? "it-IT" : "en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const timeFmt = (locale: Locale) => (v: string) =>
  `${new Date(v).toLocaleString(locale === "it" ? "it-IT" : "en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" })} UTC`;

export default async function InsightsPage({ searchParams }: { searchParams: Promise<{ run?: string; error?: string }> }) {
  const sp = await searchParams;
  await requireUser();
  const { locale, t } = await getT();
  const { db } = await commercialBrandDb();
  const runs = await listAnalyses(db, 12);
  const picked = sp.run ? await getAnalysis(db, sp.run) : null;
  const run = picked ?? runs.find((r) => r.status === "succeeded") ?? runs[0] ?? null;
  const anyRunning = runs.some((r) => r.status === "running") || run?.status === "running";
  const day = dayFmt(locale);
  const time = timeFmt(locale);

  // The report in the reader's language. An older run, or one whose translation is still running, is translated
  // now in the background and shown in its original language until then.
  const shown = run?.status === "succeeded" ? runIn(run, locale) : null;
  const waitingForTranslation = run?.status === "succeeded" && !shown;
  if (run && waitingForTranslation && !isTranslating("run", run.id, locale)) after(() => translateRun(db, run.id, locale));
  const report = (shown?.report ?? (run?.report as AnalystReport | null)) || null;
  const review = shown ? shown.review : ((run?.review as CriticReview | null) ?? null);

  return (
    <div className="stack">
      <AutoRefresh active={anyRunning || waitingForTranslation} seconds={anyRunning ? 5 : 4} />
      <div className="page-head">
        <div>
          <h1>{t("Campaign analyst")}</h1>
          <p className="tt-sub ins-intro">
            {t("An Analyst agent reads every campaign figure and recommends changes; a Critic agent checks each one against the data. Aggregates only; it never changes your ads.")}
          </p>
        </div>
        <div className="ins-head-actions">
          {runs.length > 0 && (
            <details className="export-menu">
              <summary className="tt-button tt-button-ghost">{t("Earlier analyses")}</summary>
              <nav className="export-panel ins-history" aria-label={t("Earlier analyses")}>
                {runs.map((r) => {
                  const h = runIn(r, locale)?.report?.health ?? (r.report as AnalystReport | null)?.health;
                  return (
                    <Link key={r.id} href={`/insights?run=${r.id}`} className={r.id === run?.id ? "ins-history-item ins-history-current" : "ins-history-item"} aria-current={r.id === run?.id ? "page" : undefined}>
                      <span>
                        <strong>{time(r.createdAt)}</strong>
                        <span className="tt-sub">
                          {day(r.rangeFrom)} – {day(r.rangeTo)} · {t(r.trigger)}
                        </span>
                      </span>
                      {r.status === "succeeded" && h ? (
                        <span className={`ins-health ${HEALTH[h].cls}`}>{t(HEALTH[h].label)}</span>
                      ) : (
                        <span className="tt-sub">{t(r.status)}</span>
                      )}
                    </Link>
                  );
                })}
              </nav>
            </details>
          )}
          <details className="export-menu">
            <summary className="tt-button">{t("Run analysis")}</summary>
            <form action={runAnalysisAction} className="export-panel">
              <label>
                {t("Analysis period")}
                <select name="days" defaultValue="30">
                  {[7, 14, 30, 90].map((d) => (
                    <option key={d} value={d}>
                      {t("Last {n} days", { n: d })}
                    </option>
                  ))}
                </select>
              </label>
              <input type="hidden" name="lang" value={locale} />
              <SubmitButton label={t("Run analysis now")} pending={t("Starting…")} />
              <p className="export-note">{t("Takes two to five minutes. Readable in English and Italian: switch the language at the top.")}</p>
            </form>
          </details>
        </div>
      </div>

      {!agentConfigured() && <p className="banner banner-error">{t("The Claude API key is not set on the server.")}</p>}
      {sp.error && <p className="banner banner-error">{t(ERRORS[sp.error] ?? sp.error)}</p>}

      {!run ? (
        <section className="tt-card ins-empty">
          <h2 className="tt-h2">{t("No analysis yet")}</h2>
          <p className="tt-sub">{t("Choose “Run analysis” to get the first report. It takes two to five minutes.")}</p>
        </section>
      ) : run.status === "running" ? (
        <section className="tt-card agent-working">
          <span className="agent-spinner" aria-hidden />
          <div>
            <h2 className="tt-h2">{t("Analysing {from} – {to}…", { from: day(run.rangeFrom), to: day(run.rangeTo) })}</h2>
            <p className="tt-sub">{t("The Analyst is reading the data, then the Critic checks its recommendations. This usually takes two to five minutes; the page updates by itself.")}</p>
          </div>
        </section>
      ) : run.status === "failed" ? (
        <section className="tt-card">
          <h2 className="tt-h2">{t("Analysis of {from} – {to} did not finish", { from: day(run.rangeFrom), to: day(run.rangeTo) })}</h2>
          <p className="banner banner-error">{agentErrorText(t, run.error)}</p>
        </section>
      ) : report ? (
        <>
          {waitingForTranslation && (
            <p className="banner ins-translating">
              <span className="agent-spinner" aria-hidden /> {t("Translating this report into your language… Until then it is shown as written (about a minute).")}
            </p>
          )}
          <Report
            report={report}
            review={review}
            t={t}
            period={`${day(run.rangeFrom)} – ${day(run.rangeTo)}`}
            meta={[
              t("Finished {when}", { when: run.finishedAt ? time(run.finishedAt) : "—" }),
              t("{n} data lookups", { n: Array.isArray(run.steps) ? run.steps.length : 0 }),
              run.model,
              ...(costEstimate(run.model, run.inputTokens, run.outputTokens) ? [t("API cost at most {cost}", { cost: costEstimate(run.model, run.inputTokens, run.outputTokens)! })] : []),
            ]}
          />
        </>
      ) : null}
    </div>
  );
}

// ---------- The report ----------

function Report({ report, review, t, period, meta }: { report: AnalystReport; review: CriticReview | null; t: Translate; period: string; meta: string[] }) {
  const verdicts = new Map((review?.items ?? []).map((i) => [i.id, i]));
  const byPriority = (a: Rec, b: Rec) => a.priority - b.priority;
  const active = report.recommendations.filter((r) => verdicts.get(r.id)?.verdict !== "drop").sort(byPriority);
  const dropped = report.recommendations.filter((r) => verdicts.get(r.id)?.verdict === "drop");
  const findings = (["high", "medium", "low"] as const).map((level) => ({ level, items: report.findings.filter((f) => f.severity === level) })).filter((g) => g.items.length);
  const highFindings = report.findings.filter((f) => f.severity === "high").length;

  const sections = [
    { id: "summary", label: t("Summary") },
    { id: "actions", label: t("Recommended actions"), n: active.length },
    { id: "findings", label: t("Findings"), n: report.findings.length },
    { id: "tracking", label: t("Data and tracking issues"), n: report.dataIssues.length },
    { id: "experiments", label: t("Experiments to run"), n: report.experiments.length },
    { id: "ad-copy", label: t("New ad copy to test"), n: report.creativeIdeas.length },
  ];
  const health = HEALTH[report.health];

  return (
    <div className="ins-layout">
      <nav className="ins-toc" aria-label={t("On this page")}>
        <span className="ins-toc-title">{t("On this page")}</span>
        <ol>
          {sections.map((s) => (
            <li key={s.id}>
              <a href={`#${s.id}`}>
                <span>{s.label}</span>
                {s.n != null && <span className="ins-count">{s.n}</span>}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <article className="tt-card ins-doc">
        <header id="summary" className="ins-section ins-summary">
          <div className="ins-eyebrow">
            <span className={`ins-health ${health.cls}`}>{t(health.label)}</span>
            <span>{period}</span>
          </div>
          <h2 className="ins-headline">{report.headline}</h2>
          <p className="ins-lead">{report.summary}</p>
          <dl className="ins-stats">
            <Stat label={t("Actions to take")} value={active.length} />
            <Stat label={t("High-severity findings")} value={highFindings} />
            <Stat label={t("Tracking issues")} value={report.dataIssues.length} />
            <Stat label={t("Experiments")} value={report.experiments.length} />
          </dl>
          {review && (
            <aside className="ins-callout">
              <span className="ins-callout-title">{t("Critic’s check · {level} confidence", { level: t(LEVEL[review.confidence]).toLowerCase() })}</span>
              <p>{review.summary}</p>
            </aside>
          )}
        </header>

        <Section id="actions" title={t("Recommended actions")} sub={t("In priority order. The Critic checked each one against the data.")}>
          {active.length === 0 ? (
            <p className="tt-empty">{t("None.")}</p>
          ) : (
            <ol className="ins-recs">
              {active.map((r, i) => (
                <RecItem key={r.id} n={i + 1} rec={r} verdict={verdicts.get(r.id)} t={t} />
              ))}
            </ol>
          )}
          {dropped.length > 0 && (
            <details className="ins-dropped">
              <summary>{t("Dropped by the Critic ({n})", { n: dropped.length })}</summary>
              <ul>
                {dropped.map((r) => (
                  <li key={r.id}>
                    <strong>{r.title}</strong>
                    <span className="tt-sub"> — {verdicts.get(r.id)?.reason}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {review && review.missed.length > 0 && (
            <div className="ins-missed">
              <h4>{t("What the Critic says was missed")}</h4>
              <ul>
                {review.missed.map((m, i) => (
                  <li key={i}>{m}</li>
                ))}
              </ul>
            </div>
          )}
        </Section>

        <Section id="findings" title={t("Findings")}>
          {findings.length === 0 ? (
            <p className="tt-empty">{t("None.")}</p>
          ) : (
            findings.map((g) => (
              <div key={g.level} className="ins-group">
                <h4 className={`ins-sev ins-sev-${g.level}`}>{t("{level} severity", { level: t(LEVEL[g.level]) })}</h4>
                <ul className="ins-findings">
                  {g.items.map((f, i) => (
                    <li key={i}>
                      <strong>{f.title}</strong>
                      <p>{f.detail}</p>
                      {f.evidence.length > 0 && (
                        <ul className="ins-evidence" aria-label={t("Evidence")}>
                          {f.evidence.map((e, j) => (
                            <li key={j}>{e}</li>
                          ))}
                        </ul>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </Section>

        <Section id="tracking" title={t("Data and tracking issues")} sub={t("Gaps that make the numbers less reliable. Fixing these usually comes first.")}>
          {report.dataIssues.length === 0 ? (
            <p className="tt-empty">{t("None found.")}</p>
          ) : (
            <div className="tt-table-wrap">
              <table className="tt-table ins-table">
                <thead>
                  <tr>
                    <th scope="col">{t("Issue")}</th>
                    <th scope="col">{t("Fix")}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.dataIssues.map((d, i) => (
                    <tr key={i}>
                      <td>{d.issue}</td>
                      <td>{d.fix}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>

        <Section id="experiments" title={t("Experiments to run")}>
          {report.experiments.length === 0 ? (
            <p className="tt-empty">{t("None.")}</p>
          ) : (
            <div className="tt-table-wrap">
              <table className="tt-table ins-table">
                <thead>
                  <tr>
                    <th scope="col">{t("Hypothesis")}</th>
                    <th scope="col">{t("Change")}</th>
                    <th scope="col">{t("Measure")}</th>
                    <th scope="col">{t("Success when")}</th>
                    <th scope="col" className="ins-num">
                      {t("Days")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {report.experiments.map((e, i) => (
                    <tr key={i}>
                      <td>{e.hypothesis}</td>
                      <td>{e.change}</td>
                      <td>{e.metric}</td>
                      <td>{e.successCriteria}</td>
                      <td className="ins-num">{e.durationDays}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>

        <Section id="ad-copy" title={t("New ad copy to test")}>
          {report.creativeIdeas.length === 0 ? (
            <p className="tt-empty">{t("None.")}</p>
          ) : (
            <div className="ins-ads">
              {report.creativeIdeas.map((c, i) => (
                <article key={i} className="ins-ad">
                  <span className="ins-ad-angle">
                    {c.angle}
                    {c.campaign ? ` · ${c.campaign}` : ""}
                  </span>
                  <strong className="ins-ad-headline">{c.headline}</strong>
                  <p>{c.body}</p>
                  <span className="ins-ad-cta">{c.cta}</span>
                  <p className="tt-sub ins-ad-why">{c.why}</p>
                </article>
              ))}
            </div>
          )}
        </Section>

        <footer className="ins-meta">{meta.join(" · ")}</footer>
      </article>
    </div>
  );
}

function Section({ id, title, sub, children }: { id: string; title: string; sub?: string; children: ReactNode }) {
  return (
    <section id={id} className="ins-section" aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`} className="ins-h">
        {title}
      </h3>
      {sub && <p className="tt-sub ins-section-sub">{sub}</p>}
      {children}
    </section>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function RecItem({ n, rec, verdict, t }: { n: number; rec: Rec; verdict?: Verdict; t: Translate }) {
  const revised = verdict?.verdict === "revise" && verdict.revisedAction;
  return (
    <li className="ins-rec">
      <span className="ins-rec-n" aria-hidden>
        {n}
      </span>
      <div className="ins-rec-body">
        <div className="ins-rec-head">
          <h4>{rec.title}</h4>
          {verdict && <span className={`ins-verdict ${VERDICT[verdict.verdict].cls}`}>{t(VERDICT[verdict.verdict].label)}</span>}
        </div>
        <div className="ins-rec-tags">
          <span className="tt-pill">{t("Priority {n}", { n: rec.priority })}</span>
          <span className="tt-pill">{t("Effort: {level}", { level: t(LEVEL[rec.effort]).toLowerCase() })}</span>
          {rec.campaign && <span className="tt-tag">{rec.campaign}</span>}
        </div>
        <dl className="ins-dl">
          <dt>{t("Do")}</dt>
          <dd>
            {revised ? verdict!.revisedAction : rec.action}
            {revised && <span className="ins-original">{t("(Original: {action})", { action: rec.action })}</span>}
          </dd>
          <dt>{t("Why")}</dt>
          <dd>{rec.why}</dd>
          <dt>{t("Expected impact")}</dt>
          <dd>{rec.expectedImpact}</dd>
          {verdict && (
            <>
              <dt>{t("Critic")}</dt>
              <dd className="tt-sub">{verdict.reason}</dd>
            </>
          )}
        </dl>
      </div>
    </li>
  );
}
