import Link from "next/link";
import { after } from "next/server";
import type { Locale } from "@tuego/ui";
import { commercialBrandDb } from "@/lib/brand";
import { getT } from "@/lib/i18n";
import { requireUser } from "@/lib/session";
import { lastDays } from "@/server/reporting";
import { agentConfigured, type AgentStep } from "@/server/agent/engine";
import { listQuestions } from "@/server/agent/ask";
import { isTranslating, questionIn, translateQuestion } from "@/server/agent/translate";
import { AutoRefresh } from "@/components/agent/AutoRefresh";
import { RichText } from "@/components/agent/RichText";
import { SubmitButton } from "@/components/agent/SubmitButton";
import { agentErrorText } from "@/components/agent/agent-text";
import { askAction } from "../insights/actions";

export async function generateMetadata() {
  const { t } = await getT();
  return { title: t("Ask") };
}

const LANGUAGE_NAME: Record<string, string> = { en: "English", it: "Italian" };
const timeFmt = (locale: Locale) => (v: string) =>
  `${new Date(v).toLocaleString(locale === "it" ? "it-IT" : "en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" })} UTC`;
const dayFmt = (locale: Locale) => (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString(locale === "it" ? "it-IT" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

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
  const { db } = await commercialBrandDb();
  const questions = await listQuestions(db, 30);
  const running = questions.some((q) => q.status === "running");
  // Answers in the reader's language; any not yet translated are translated in the background meanwhile.
  const missing = questions.filter((q) => q.status === "succeeded" && !questionIn(q, locale));
  for (const q of missing.slice(0, 10)) if (!isTranslating("question", q.id, locale)) after(() => translateQuestion(db, q.id, locale));
  const time = timeFmt(locale);
  const day = dayFmt(locale);

  return (
    <div className="stack">
      <AutoRefresh active={running || missing.length > 0} seconds={3} />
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
            {t("Your question (period on screen: {from} – {to})", { from: day(range.from), to: day(range.to) })}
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
        <section className="tt-card ask-thread" id="latest" aria-label={t("Questions and answers")}>
          <h2 className="ins-h">{t("Questions and answers")}</h2>
          <ol className="ask-list">
            {questions.map((q) => {
              const steps = (Array.isArray(q.steps) ? q.steps : []) as AgentStep[];
              const shown = questionIn(q, locale);
              return (
                <li key={q.id} className="ask-item">
                  <div className="ask-q">
                    <h3>{shown?.question ?? q.question}</h3>
                    <span className="tt-sub ask-meta">
                      {time(q.createdAt)}
                      {q.rangeFrom && q.rangeTo && ` · ${t("period {from} – {to}", { from: day(q.rangeFrom), to: day(q.rangeTo) })}`}
                      {shown?.translated && ` · ${t("translated from {language}", { language: t(LANGUAGE_NAME[q.lang] ?? q.lang) })}`}
                    </span>
                  </div>
                  {q.status === "running" ? (
                    <p className="agent-working">
                      <span className="agent-spinner" aria-hidden /> {t("Looking up the figures…")}
                    </p>
                  ) : q.status === "failed" ? (
                    <p className="banner banner-error">{agentErrorText(t, q.error)}</p>
                  ) : (
                    <>
                      {!shown && (
                        <p className="tt-sub ask-translating">
                          <span className="agent-spinner" aria-hidden /> {t("Translating into your language…")}
                        </p>
                      )}
                      <div className="ask-a">
                        <RichText text={shown?.answer ?? q.answer ?? ""} />
                      </div>
                    </>
                  )}
                  {steps.length > 0 && q.status !== "running" && (
                    <details className="tt-sub ask-how">
                      <summary>{t("How this was worked out ({n} data lookups)", { n: steps.length })}</summary>
                      <ul>
                        {steps.map((st, i) => {
                          const input = (st.input ?? {}) as Record<string, string>;
                          const extra = Object.entries(input)
                            .filter(([k]) => k !== "from" && k !== "to")
                            .map(([k, v]) => `${k}: ${v}`)
                            .join(", ");
                          return (
                            <li key={i}>
                              {t(TOOL_LABELS[st.tool] ?? st.tool)}
                              {input.from && ` · ${input.from} – ${input.to}`}
                              {extra && ` · ${extra}`}
                              {!st.ok && ` · ${t("failed")}`}
                            </li>
                          );
                        })}
                      </ul>
                    </details>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      )}
    </div>
  );
}
