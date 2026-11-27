import Link from "next/link";
import { formatDateTime } from "@tuego/ui";
import { brandDb } from "@/lib/brand";
import { getT } from "@/lib/i18n";
import { requireUser } from "@/lib/session";
import { lastDays } from "@/server/reporting";
import { agentConfigured, type AgentStep } from "@/server/agent/engine";
import { listQuestions } from "@/server/agent/ask";
import { AutoRefresh } from "@/components/agent/AutoRefresh";
import { RichText } from "@/components/agent/RichText";
import { SubmitButton } from "@/components/agent/SubmitButton";
import { agentErrorText } from "@/components/agent/agent-text";
import { askAction } from "../insights/actions";

export async function generateMetadata() {
  const { t } = await getT();
  return { title: t("Ask") };
}

const isDate = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

const EXAMPLES = [
  "How is cost per qualified calculated, and why does it say “None yet”?",
  "Google Ads shows more clicks than the tracker. Why?",
  "Which campaign should get more budget this week, and which less?",
  "Why do so many enquiries have no campaign?",
  "Compare this period with the one before: what changed most?",
];

const ERRORS: Record<string, string> = {
  not_configured: "The Claude API key is not set on the server.",
  daily_limit: "Today's question limit is reached (a spending guard). Try again tomorrow.",
  empty: "Type a question first.",
};

/** Names of the data lookups, in words. */
const TOOL_LABELS: Record<string, string> = {
  get_period_summary: "Period totals",
  get_campaigns: "Campaigns",
  get_creatives: "Creatives",
  get_daily: "Daily figures",
  get_site_traffic: "Site traffic (GA4)",
  get_enquiry_breakdown: "Enquiry breakdown",
  get_ad_rows: "Raw ad rows",
  get_setup_and_sync: "Sync and matching setup",
};

export default async function AskPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; q?: string; error?: string }> }) {
  const sp = await searchParams;
  await requireUser();
  const { locale, t } = await getT();
  const range = isDate(sp.from) && isDate(sp.to) && sp.from! <= sp.to! ? { from: sp.from!, to: sp.to! } : lastDays(30);
  const { db } = await brandDb();
  const questions = await listQuestions(db, 30);
  const running = questions.some((q) => q.status === "running");

  return (
    <div className="stack">
      <AutoRefresh active={running} seconds={3} />
      <div>
        <h1>{t("Ask about the numbers")}</h1>
        <p className="tt-sub">
          {t("Doubt a figure, or see a different number in an ad platform? Ask in plain words. The assistant looks the figures up in the tracker, shows how each number is calculated, and explains differences. It reads aggregates only and cannot change anything.")}
        </p>
      </div>

      {!agentConfigured() && <p className="banner banner-error">{t("The Claude API key is not set on the server.")}</p>}
      {sp.error && <p className="banner banner-error">{t(ERRORS[sp.error] ?? sp.error)}</p>}

      <section className="tt-card">
        <form action={askAction} className="agent-ask">
          <input type="hidden" name="from" value={range.from} />
          <input type="hidden" name="to" value={range.to} />
          <input type="hidden" name="lang" value={locale} />
          <label htmlFor="question" className="tt-sub">
            {t("Your question (period on screen: {from} – {to})", { from: range.from, to: range.to })}
          </label>
          <textarea id="question" name="question" rows={3} maxLength={2000} required defaultValue={sp.q ?? ""} placeholder={t("e.g. Why is the cost per click AED 55 when Google shows less?")} />
          <div className="agent-ask-foot">
            <div className="chips">
              {EXAMPLES.map((e) => (
                <Link key={e} href={`/ask?${new URLSearchParams({ from: range.from, to: range.to, q: t(e) })}`}>
                  {t(e)}
                </Link>
              ))}
            </div>
            <SubmitButton label={t("Ask")} pending={t("Sending…")} />
          </div>
        </form>
      </section>

      {questions.length === 0 ? (
        <p className="tt-empty">{t("No questions yet.")}</p>
      ) : (
        <div className="stack" id="latest">
          {questions.map((q) => {
            const steps = (Array.isArray(q.steps) ? q.steps : []) as AgentStep[];
            return (
              <article key={q.id} className="tt-card agent-qa">
                <div className="agent-q">
                  <strong>{q.question}</strong>
                  <span className="tt-sub">
                    {formatDateTime(q.createdAt)}
                    {q.rangeFrom && ` · ${q.rangeFrom} – ${q.rangeTo}`}
                  </span>
                </div>
                {q.status === "running" ? (
                  <p className="agent-working">
                    <span className="agent-spinner" aria-hidden /> {t("Looking up the figures…")}
                  </p>
                ) : q.status === "failed" ? (
                  <p className="banner banner-error">{agentErrorText(t, q.error)}</p>
                ) : (
                  <RichText text={q.answer ?? ""} />
                )}
                {steps.length > 0 && q.status !== "running" && (
                  <details className="tt-sub">
                    <summary>{t("How this was worked out ({n} data lookups)", { n: steps.length })}</summary>
                    <ul>
                      {steps.map((s, i) => {
                        const input = (s.input ?? {}) as Record<string, string>;
                        const extra = Object.entries(input)
                          .filter(([k]) => k !== "from" && k !== "to")
                          .map(([k, v]) => `${k}: ${v}`)
                          .join(", ");
                        return (
                          <li key={i}>
                            {t(TOOL_LABELS[s.tool] ?? s.tool)}
                            {input.from && ` · ${input.from} – ${input.to}`}
                            {extra && ` · ${extra}`}
                            {!s.ok && ` · ${t("failed")}`}
                          </li>
                        );
                      })}
                    </ul>
                  </details>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
