import Link from "next/link";
import { formatDateTime, LOCALES, type Translate } from "@tuego/ui";
import { brandDb } from "@/lib/brand";
import { getT } from "@/lib/i18n";
import { requireUser } from "@/lib/session";
import { agentConfigured } from "@/server/agent/engine";
import { getAnalysis, listAnalyses, type AnalystReport, type CriticReview } from "@/server/agent/analyst";
import { AutoRefresh } from "@/components/agent/AutoRefresh";
import { SubmitButton } from "@/components/agent/SubmitButton";
import { agentErrorText, costEstimate } from "@/components/agent/agent-text";
import { runAnalysisAction } from "./actions";

export async function generateMetadata() {
  const { t } = await getT();
  return { title: t("Insights") };
}

const HEALTH_CLASS = { good: "tt-badge-qualified", watch: "tt-badge-new", poor: "tt-badge-not", insufficient_data: "" } as const;
const HEALTH_LABEL = { good: "Good", watch: "Watch", poor: "Poor", insufficient_data: "Too little data" } as const;
const VERDICT_CLASS = { keep: "tt-badge-qualified", revise: "tt-badge-new", drop: "tt-badge-not" } as const;
const VERDICT_LABEL = { keep: "Critic: keep", revise: "Critic: revise", drop: "Critic: drop" } as const;
const LEVEL_LABEL = { high: "High", medium: "Medium", low: "Low" } as const;
const ERRORS: Record<string, string> = {
  not_configured: "The Claude API key is not set on the server.",
  busy: "An analysis is already running. It appears below when done.",
  daily_limit: "Today's analysis limit is reached (a spending guard). Try again tomorrow.",
};

export default async function InsightsPage({ searchParams }: { searchParams: Promise<{ run?: string; error?: string }> }) {
  const sp = await searchParams;
  await requireUser();
  const { locale, t } = await getT();
  const { db } = await brandDb();
  const runs = await listAnalyses(db, 12);
  const picked = sp.run ? await getAnalysis(db, sp.run) : null;
  const run = picked ?? runs.find((r) => r.status === "succeeded") ?? runs[0] ?? null;
  const anyRunning = runs.some((r) => r.status === "running") || run?.status === "running";
  const report = run?.report as AnalystReport | null;
  const review = run?.review as CriticReview | null;

  return (
    <div className="stack">
      <AutoRefresh active={anyRunning} />
      <div className="page-head">
        <div>
          <h1>{t("Campaign analyst")}</h1>
          <p className="tt-sub">
            {t("An Analyst agent studies every campaign figure and recommends changes; a Critic agent checks each recommendation against the data before you see it. It reads aggregates only (no names, emails or phone numbers) and never changes your ads. Runs every morning at 05:00 UTC.")}
          </p>
        </div>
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
            <label>
              {t("Report language")}
              <select name="lang" defaultValue={locale}>
                {LOCALES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>
            <SubmitButton label={t("Run analysis now")} pending={t("Starting…")} />
            <p className="export-note">{t("Takes two to five minutes. Aggregates only; it never changes your ads.")}</p>
          </form>
        </details>
      </div>

      {!agentConfigured() && <p className="banner banner-error">{t("The Claude API key is not set on the server.")}</p>}
      {sp.error && <p className="banner banner-error">{t(ERRORS[sp.error] ?? sp.error)}</p>}

      {!run ? (
        <section className="tt-card">
          <p className="tt-empty">{t("No analysis yet. Run one now, or wait for the morning run.")}</p>
        </section>
      ) : run.status === "running" ? (
        <section className="tt-card agent-working">
          <span className="agent-spinner" aria-hidden />
          <div>
            <h3 className="tt-h3">{t("Analysing {from} – {to}…", { from: run.rangeFrom, to: run.rangeTo })}</h3>
            <p className="tt-sub">{t("The Analyst is reading the data, then the Critic checks its recommendations. This usually takes two to five minutes; the page updates by itself.")}</p>
          </div>
        </section>
      ) : run.status === "failed" ? (
        <section className="tt-card">
          <h3 className="tt-h3">{t("Analysis of {from} – {to} did not finish", { from: run.rangeFrom, to: run.rangeTo })}</h3>
          <p className="banner banner-error">{agentErrorText(t, run.error)}</p>
        </section>
      ) : report ? (
        <Report report={report} review={review} t={t} />
      ) : null}

      {run && run.status !== "running" && (
        <p className="tt-sub">
          {t("Period {from} – {to} · finished {when} · {model} · {calls} data lookups", {
            from: run.rangeFrom,
            to: run.rangeTo,
            when: run.finishedAt ? formatDateTime(run.finishedAt) : "—",
            model: run.model,
            calls: Array.isArray(run.steps) ? run.steps.length : 0,
          })}
          {costEstimate(run.model, run.inputTokens, run.outputTokens) && ` · ${t("API cost at most {cost}", { cost: costEstimate(run.model, run.inputTokens, run.outputTokens)! })}`}
        </p>
      )}

      <section className="tt-card">
        <h3 className="tt-h3">{t("Earlier analyses")}</h3>
        {runs.length === 0 ? (
          <p className="tt-empty">{t("None yet.")}</p>
        ) : (
          <div className="tt-table-wrap">
            <table className="tt-table">
              <thead>
                <tr>
                  <th>{t("Started")}</th>
                  <th>{t("Period")}</th>
                  <th>{t("Trigger")}</th>
                  <th>{t("Status")}</th>
                  <th>{t("Headline")}</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((r) => (
                  <tr key={r.id} className={r.id === run?.id ? "agent-row-current" : undefined}>
                    <td>
                      <Link href={`/insights?run=${r.id}`}>{formatDateTime(r.createdAt)}</Link>
                    </td>
                    <td className="tt-nowrap">
                      {r.rangeFrom} – {r.rangeTo}
                    </td>
                    <td>{t(r.trigger)}</td>
                    <td>{t(r.status)}</td>
                    <td className="tt-sub">{(r.report as AnalystReport | null)?.headline ?? (r.status === "failed" ? agentErrorText(t, r.error) : "")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function Report({ report, review, t }: { report: AnalystReport; review: CriticReview | null; t: Translate }) {
  const verdicts = new Map((review?.items ?? []).map((i) => [i.id, i]));
  const order = { keep: 0, revise: 1, drop: 2 } as const;
  const recs = [...report.recommendations].sort(
    (a, b) => order[verdicts.get(a.id)?.verdict ?? "keep"] - order[verdicts.get(b.id)?.verdict ?? "keep"] || a.priority - b.priority,
  );
  return (
    <>
      <section className="tt-card agent-headline">
        <span className={`tt-badge ${HEALTH_CLASS[report.health]}`}>{t(HEALTH_LABEL[report.health])}</span>
        <h2 className="tt-h2">{report.headline}</h2>
        <p>{report.summary}</p>
        {review && (
          <p className="agent-critic">
            <strong>{t("Critic ({level} confidence):", { level: t(LEVEL_LABEL[review.confidence]).toLowerCase() })}</strong> {review.summary}
          </p>
        )}
      </section>

      <section className="tt-card">
        <h3 className="tt-h3">{t("Recommendations")}</h3>
        {recs.length === 0 ? (
          <p className="tt-empty">{t("None.")}</p>
        ) : (
          <ol className="agent-recs">
            {recs.map((r) => {
              const v = verdicts.get(r.id);
              return (
                <li key={r.id} className={v?.verdict === "drop" ? "agent-dropped" : undefined}>
                  <div className="agent-rec-head">
                    <strong>{r.title}</strong>
                    <span className="tt-pill">{t("Priority {n}", { n: r.priority })}</span>
                    <span className="tt-pill">{t("Effort: {level}", { level: t(LEVEL_LABEL[r.effort]).toLowerCase() })}</span>
                    {r.campaign && <span className="tt-tag">{r.campaign}</span>}
                    {v && <span className={`tt-badge ${VERDICT_CLASS[v.verdict]}`}>{t(VERDICT_LABEL[v.verdict])}</span>}
                  </div>
                  <p>
                    <strong>{t("Do:")}</strong> {v?.verdict === "revise" && v.revisedAction ? v.revisedAction : r.action}
                  </p>
                  <p className="tt-sub">
                    <strong>{t("Why:")}</strong> {r.why} <strong>{t("Expected:")}</strong> {r.expectedImpact}
                  </p>
                  {v && (
                    <p className="tt-sub">
                      <strong>{t("Critic:")}</strong> {v.reason}
                      {v.verdict === "revise" && v.revisedAction && (
                        <>
                          {" "}
                          <span className="muted">{t("(Original: {action})", { action: r.action })}</span>
                        </>
                      )}
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
        )}
        {review && review.missed.length > 0 && (
          <>
            <h4 className="agent-h4">{t("What the Critic says was missed")}</h4>
            <ul>
              {review.missed.map((m, i) => (
                <li key={i}>{m}</li>
              ))}
            </ul>
          </>
        )}
      </section>

      <div className="grid">
        <section className="tt-card">
          <h3 className="tt-h3">{t("Findings")}</h3>
          {report.findings.length === 0 ? (
            <p className="tt-empty">{t("None.")}</p>
          ) : (
            <ul className="agent-list">
              {report.findings.map((f, i) => (
                <li key={i}>
                  <span className={`tt-badge ${f.severity === "high" ? "tt-badge-not" : f.severity === "medium" ? "tt-badge-new" : ""}`}>{t(LEVEL_LABEL[f.severity])}</span> <strong>{f.title}</strong>
                  <p>{f.detail}</p>
                  {f.evidence.length > 0 && <p className="tt-sub">{f.evidence.join(" · ")}</p>}
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="tt-card">
          <h3 className="tt-h3">{t("Data and tracking issues")}</h3>
          {report.dataIssues.length === 0 ? (
            <p className="tt-empty">{t("None found.")}</p>
          ) : (
            <ul className="agent-list">
              {report.dataIssues.map((d, i) => (
                <li key={i}>
                  <strong>{d.issue}</strong>
                  <p className="tt-sub">
                    {t("Fix:")} {d.fix}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="tt-card">
        <h3 className="tt-h3">{t("Experiments to run")}</h3>
        {report.experiments.length === 0 ? (
          <p className="tt-empty">{t("None.")}</p>
        ) : (
          <div className="tt-table-wrap">
            <table className="tt-table">
              <thead>
                <tr>
                  <th>{t("Hypothesis")}</th>
                  <th>{t("Change")}</th>
                  <th>{t("Measure")}</th>
                  <th>{t("Success when")}</th>
                  <th>{t("Days")}</th>
                </tr>
              </thead>
              <tbody>
                {report.experiments.map((e, i) => (
                  <tr key={i}>
                    <td>{e.hypothesis}</td>
                    <td>{e.change}</td>
                    <td>{e.metric}</td>
                    <td>{e.successCriteria}</td>
                    <td>{e.durationDays}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="tt-card">
        <h3 className="tt-h3">{t("New ad copy to test")}</h3>
        {report.creativeIdeas.length === 0 ? (
          <p className="tt-empty">{t("None.")}</p>
        ) : (
          <div className="agent-ideas">
            {report.creativeIdeas.map((c, i) => (
              <article key={i} className="agent-idea">
                <span className="tt-sub">
                  {c.angle}
                  {c.campaign ? ` · ${c.campaign}` : ""}
                </span>
                <strong>{c.headline}</strong>
                <p>{c.body}</p>
                <span className="tt-pill">{c.cta}</span>
                <p className="tt-sub">{c.why}</p>
              </article>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
