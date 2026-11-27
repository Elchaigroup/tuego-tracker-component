import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { LOCALES, type Locale } from "@tuego/ui";
import type { Db } from "@/db/client";
import { agentQuestions, agentRuns } from "@/db/schema";
import { env } from "@/lib/env";
import { analystReportSchema, criticReviewSchema, REPORT_INPUT, REVIEW_INPUT, type AnalystReport, type CriticReview } from "./analyst";
import { defineTool, runAgent } from "./engine";

// Analyses and answers are written once, in the language of whoever started them, then translated into the
// other interface languages and stored, so the EN / IT switch shows every piece of content in its language.
// Translation never changes a figure: ids, ratings, numbers and names are copied back from the original.

const LANGUAGE: Record<Locale, string> = { en: "English", it: "Italian" };

const RULES = `Rules:
- Translate every human-readable sentence, title and label. Write natural business language a marketing manager would use, not word-for-word.
- Keep exactly as they are: numbers, currency amounts and codes (AED, USD), dates, percentages, IDs, campaign and ad names, platform and product names (LinkedIn, Google Ads, YouTube, Meta, GA4, TUEGO, Center AI Vision), UTM tags and parameter names, metric abbreviations (CTR, CPC, CPM), URLs, and anything in backticks.
- Keep the formatting: paragraphs, "- " bullets, **bold**.`;

/** Fields copied from the original whatever the translation says: they are codes or names, not prose. */
const FIXED = new Set(["id", "health", "severity", "effort", "priority", "verdict", "confidence", "campaign", "durationDays"]);

/** The original with each prose string replaced by the translation at the same place, when there is one. */
export function mergeTranslation<T>(original: T, translated: unknown, key?: string): T {
  if (typeof original === "string") return (key && FIXED.has(key) ? original : typeof translated === "string" && translated.trim() ? translated : original) as T;
  if (Array.isArray(original)) return original.map((v, i) => mergeTranslation(v, Array.isArray(translated) ? translated[i] : undefined, key)) as T;
  if (original && typeof original === "object") {
    const t = translated && typeof translated === "object" ? (translated as Record<string, unknown>) : {};
    return Object.fromEntries(Object.entries(original).map(([k, v]) => [k, FIXED.has(k) ? v : mergeTranslation(v, t[k], k)])) as T;
  }
  return original;
}

/** Runs promised for an id and language, so a page refreshing every few seconds does not start the same work twice. */
const inFlight = new Map<string, Promise<void>>();
function once(key: string, work: () => Promise<void>): Promise<void> {
  const running = inFlight.get(key);
  if (running) return running;
  const p = work()
    .catch((err) => console.error(`[agent] translation ${key} failed`, err))
    .finally(() => inFlight.delete(key));
  inFlight.set(key, p);
  return p;
}
export const isTranslating = (kind: "run" | "question", id: string, lang: Locale) => inFlight.has(`${kind}:${id}:${lang}`);

const otherLocales = (lang: string) => LOCALES.map((l) => l.code).filter((c) => c !== lang);

export function translateRun(db: Db, id: string, to: Locale): Promise<void> {
  return once(`run:${id}:${to}`, async () => {
    const [run] = await db.select().from(agentRuns).where(eq(agentRuns.id, id)).limit(1);
    if (!run?.report || run.lang === to || run.translations?.[to]) return;
    const source = { report: run.report as AnalystReport, review: (run.review as CriticReview | null) ?? null };
    const sink: { value?: { report: AnalystReport; review?: CriticReview | null } } = {};
    await runAgent({
      model: env.translateModel(),
      system: `You translate a marketing analysis report from ${LANGUAGE[run.lang as Locale] ?? "English"} into ${LANGUAGE[to]}.\n${RULES}\n- Return the same structure with the same number of items in the same order, through submit_translation.`,
      prompt: JSON.stringify(source),
      tools: [
        defineTool({
          name: "submit_translation",
          description: "Submit the translated report (and review, when there is one).",
          inputSchema: { type: "object", properties: { report: REPORT_INPUT, review: { anyOf: [REVIEW_INPUT, { type: "null" }] } }, required: ["report"], additionalProperties: false },
          schema: z.object({ report: analystReportSchema, review: criticReviewSchema.nullable().optional() }),
          run: async (input: { report: AnalystReport; review?: CriticReview | null }) => {
            sink.value = input;
            return "Saved. Reply with one word: done.";
          },
        }),
      ],
      effort: "low",
      maxTurns: 4,
      maxTokens: 32_000,
    });
    if (!sink.value) throw new Error("No translation submitted");
    const value = {
      report: mergeTranslation(source.report, sink.value.report),
      review: source.review ? mergeTranslation(source.review, sink.value.review) : null,
    };
    // Re-read so a translation into another language saved meanwhile is kept.
    const [fresh] = await db.select({ translations: agentRuns.translations }).from(agentRuns).where(eq(agentRuns.id, id)).limit(1);
    await db
      .update(agentRuns)
      .set({ translations: { ...(fresh?.translations ?? {}), [to]: value } })
      .where(eq(agentRuns.id, id));
  });
}

export function translateQuestion(db: Db, id: string, to: Locale): Promise<void> {
  return once(`question:${id}:${to}`, async () => {
    const [q] = await db.select().from(agentQuestions).where(eq(agentQuestions.id, id)).limit(1);
    if (!q?.answer || q.status !== "succeeded" || q.lang === to || q.translations?.[to]) return;
    const res = await runAgent({
      model: env.translateModel(),
      system: `You translate a question and its answer about marketing figures into ${LANGUAGE[to]}.\n${RULES}\n- The question may already be in ${LANGUAGE[to]}; then keep it as written.\n- Reply with exactly two parts: the question, then a line containing only ---, then the answer. Nothing else.`,
      prompt: `${q.question}\n---\n${q.answer}`,
      tools: [],
      effort: "low",
      maxTurns: 1,
      maxTokens: 8_000,
    });
    const at = res.text.indexOf("\n---\n");
    const question = at >= 0 ? res.text.slice(0, at).trim() : q.question;
    const answer = (at >= 0 ? res.text.slice(at + 5) : res.text).trim();
    if (!answer) throw new Error("Empty translation");
    const [fresh] = await db.select({ translations: agentQuestions.translations }).from(agentQuestions).where(eq(agentQuestions.id, id)).limit(1);
    await db
      .update(agentQuestions)
      .set({ translations: { ...(fresh?.translations ?? {}), [to]: { question, answer } } })
      .where(eq(agentQuestions.id, id));
  });
}

/** After a run or answer is saved: translate it into every other interface language. */
export async function translateRunEverywhere(db: Db, id: string, lang: string) {
  for (const to of otherLocales(lang)) await translateRun(db, id, to);
}
export async function translateQuestionEverywhere(db: Db, id: string, lang: string) {
  for (const to of otherLocales(lang)) await translateQuestion(db, id, to);
}

/** The run's report and review in `lang`: the original, a stored translation, or null when one is still needed. */
export function runIn(run: { lang: string; report: unknown; review: unknown; translations: Record<string, { report: unknown; review: unknown }> | null }, lang: Locale) {
  if (run.lang === lang) return { report: run.report as AnalystReport | null, review: run.review as CriticReview | null, translated: false };
  const t = run.translations?.[lang];
  return t ? { report: t.report as AnalystReport, review: t.review as CriticReview | null, translated: true } : null;
}

export function questionIn(q: { lang: string; question: string; answer: string | null; translations: Record<string, { question: string; answer: string }> | null }, lang: Locale) {
  if (q.lang === lang) return { question: q.question, answer: q.answer, translated: false };
  const t = q.translations?.[lang];
  return t ? { question: t.question, answer: t.answer, translated: true } : null;
}
