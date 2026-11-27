import "server-only";
import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { trailingRange, type DateRange } from "@tuego/core";
import type { Locale } from "@tuego/ui";
import type { Db } from "@/db/client";
import { agentRuns } from "@/db/schema";
import { brandById, DEFAULT_BRAND, type Brand, type BrandId } from "@/lib/brands";
import { env } from "@/lib/env";
import { AgentError, defineTool, runAgent, type AgentStep } from "./engine";
import { dataTools, definitions } from "./tools";

// The campaign analyst: an Analyst agent studies the period with the data tools and submits a report;
// a Critic agent then checks every recommendation against the same data and keeps, revises or drops it.

const severity = z.enum(["high", "medium", "low"]);

export const analystReportSchema = z.object({
  headline: z.string().min(1),
  health: z.enum(["good", "watch", "poor", "insufficient_data"]),
  summary: z.string().min(1),
  findings: z.array(z.object({ title: z.string(), detail: z.string(), evidence: z.array(z.string()), severity })).max(12),
  recommendations: z
    .array(
      z.object({
        id: z.string(),
        title: z.string(),
        action: z.string(),
        why: z.string(),
        expectedImpact: z.string(),
        effort: severity,
        priority: z.number().int().min(1).max(3),
        campaign: z.string().nullable().optional(),
      }),
    )
    .max(10),
  experiments: z
    .array(z.object({ hypothesis: z.string(), change: z.string(), metric: z.string(), successCriteria: z.string(), durationDays: z.number().int().min(1).max(90) }))
    .max(6),
  creativeIdeas: z
    .array(z.object({ campaign: z.string().nullable().optional(), angle: z.string(), headline: z.string(), body: z.string(), cta: z.string(), why: z.string() }))
    .max(8),
  dataIssues: z.array(z.object({ issue: z.string(), fix: z.string() })).max(10),
});
export type AnalystReport = z.infer<typeof analystReportSchema>;

export const criticReviewSchema = z.object({
  summary: z.string().min(1),
  confidence: severity,
  items: z.array(z.object({ id: z.string(), verdict: z.enum(["keep", "revise", "drop"]), reason: z.string(), revisedAction: z.string().nullable().optional() })),
  missed: z.array(z.string()).max(6),
});
export type CriticReview = z.infer<typeof criticReviewSchema>;

const str = { type: "string" };
const strList = { type: "array", items: str };
const sev = { type: "string", enum: ["high", "medium", "low"] };
const obj = (properties: Record<string, unknown>, required = Object.keys(properties)) => ({ type: "object", properties, required, additionalProperties: false });

export const REPORT_INPUT = obj({
  headline: { type: "string", description: "One sentence: the most important thing about this period." },
  health: { type: "string", enum: ["good", "watch", "poor", "insufficient_data"] },
  summary: { type: "string", description: "Three to five sentences for a busy manager, with the key numbers." },
  findings: { type: "array", items: obj({ title: str, detail: str, evidence: { ...strList, description: "The exact figures this rests on, with period." }, severity: sev }) },
  recommendations: {
    type: "array",
    description: "Concrete changes, most valuable first. Each must name the platform/campaign and what to change, and follow from the evidence.",
    items: obj(
      { id: { type: "string", description: "R1, R2, …" }, title: str, action: str, why: str, expectedImpact: str, effort: sev, priority: { type: "integer", enum: [1, 2, 3] }, campaign: { type: ["string", "null"] } },
      ["id", "title", "action", "why", "expectedImpact", "effort", "priority"],
    ),
  },
  experiments: { type: "array", items: obj({ hypothesis: str, change: str, metric: str, successCriteria: str, durationDays: { type: "integer" } }) },
  creativeIdeas: {
    type: "array",
    description: "New ad copy to test, grounded in what is and isn't working. Fit the platform's format.",
    items: obj({ campaign: { type: ["string", "null"] }, angle: str, headline: str, body: str, cta: str, why: str }, ["angle", "headline", "body", "cta", "why"]),
  },
  dataIssues: { type: "array", description: "Tracking or data gaps that make the numbers less trustworthy, with the fix.", items: obj({ issue: str, fix: str }) },
});

export const REVIEW_INPUT = obj({
  summary: { type: "string", description: "Two or three sentences: how far the report can be trusted." },
  confidence: sev,
  items: {
    type: "array",
    description: "One per recommendation, by its id.",
    items: obj({ id: str, verdict: { type: "string", enum: ["keep", "revise", "drop"] }, reason: str, revisedAction: { type: ["string", "null"] } }, ["id", "verdict", "reason"]),
  },
  missed: { ...strList, description: "Important opportunities or risks the report missed." },
});

const languageLine = (lang: Locale) =>
  lang === "it" ? "Write every text field in Italian (keep campaign names, IDs, metric codes and numbers as they are)." : "Write every text field in English.";

const analystSystem = (brand: Brand) => `You are the senior performance-marketing analyst for ${brand.about}.
The business goal is qualified B2B enquiries at or below the cost-per-qualified target, not cheap clicks.

Work like a careful analyst:
- Pull the data with the tools before concluding anything. Start with get_period_summary, then get_campaigns, then whatever the question needs (creatives, daily trend, traffic, enquiry quality, setup and sync).
- Every claim must rest on figures you fetched; quote them with the period. Never invent or estimate a number you could have fetched.
- Judge by volume: say when there is too little data (few clicks, few enquiries, few days) for a conclusion, and recommend how to get a clean read instead of over-reading noise.
- Separate tracking problems (enquiries with no campaign tag, unmatched tags, sync failures) from performance problems; fixing attribution often comes first.
- Recommendations must be specific and doable in the ad platforms this week: which campaign, what to change (budget, bid strategy, audience, placement, creative, landing page, tags), and the expected effect.
- Creative ideas should fit the B2B buyers this brand sells to and the platform's format.
When you are done, call submit_report once with your complete report. Do not write the report as plain text.

${definitions(brand)}`;

const criticSystem = (brand: Brand) => `You are a sceptical reviewer checking a marketing analyst's report on ${brand.name}'s paid campaigns before anyone acts on it.
For each recommendation decide keep, revise or drop:
- Verify the figures it relies on with the tools. Drop anything resting on a wrong number or on too little data to support it; revise anything directionally right but too vague, too risky or mis-sized.
- Prefer cheap, reversible steps when evidence is thin. Flag anything that could waste budget.
Also list important things the report missed. When done, call submit_review once.

${definitions(brand)}`;

function submitTool<T>(name: string, description: string, inputSchema: Record<string, unknown>, schema: z.ZodType<T>, sink: { value?: T }) {
  return defineTool({
    name,
    description,
    inputSchema,
    schema,
    run: async (input: T) => {
      sink.value = input;
      return "Saved. You are finished: reply with one short line and no further tool calls.";
    },
  });
}

/** Rows stuck in "running" (the server restarted mid-run) are closed as failed. */
async function closeStale(db: Db) {
  await db
    .update(agentRuns)
    .set({ status: "failed", error: "Interrupted (server restarted).", finishedAt: new Date().toISOString() })
    .where(and(eq(agentRuns.status, "running"), lt(agentRuns.createdAt, sql`now() - interval '30 minutes'`)));
}

export type StartResult = { ok: true; id: string } | { ok: false; reason: "not_configured" | "busy" | "daily_limit" };

/** Creates the run row, or says why not. The caller then calls `executeAnalysis` (in the background). */
export async function startAnalysis(db: Db, opts: { range?: DateRange; lang: Locale; trigger: "manual" | "cron"; by: string | null }): Promise<StartResult> {
  if (!env.anthropicApiKey()) return { ok: false, reason: "not_configured" };
  await closeStale(db);
  const [running] = await db.select({ id: agentRuns.id }).from(agentRuns).where(eq(agentRuns.status, "running")).limit(1);
  if (running) return { ok: false, reason: "busy" };
  const [{ n }] = (await db
    .select({ n: sql<number>`count(*)::int` })
    .from(agentRuns)
    .where(gte(agentRuns.createdAt, sql`date_trunc('day', now() at time zone 'utc') at time zone 'utc'`))) as [{ n: number }];
  if (n >= env.agentRunsPerDay()) return { ok: false, reason: "daily_limit" };
  // The period ends today, like the Overview's "last N days".
  const days = env.agentAnalysisDays();
  const range = opts.range ?? trailingRange(days - 1);
  const [row] = await db
    .insert(agentRuns)
    .values({ trigger: opts.trigger, rangeFrom: range.from, rangeTo: range.to, lang: opts.lang, model: env.agentModel(), createdBy: opts.by })
    .returning({ id: agentRuns.id });
  return { ok: true, id: row!.id };
}

export async function executeAnalysis(db: Db, id: string, brandId: BrandId = DEFAULT_BRAND): Promise<void> {
  const brand = brandById(brandId);
  const [run] = await db.select().from(agentRuns).where(eq(agentRuns.id, id)).limit(1);
  if (!run) return;
  const lang = (run.lang === "it" ? "it" : "en") as Locale;
  const range = { from: run.rangeFrom, to: run.rangeTo };
  const today = new Date().toISOString().slice(0, 10);
  let steps: AgentStep[] = [];
  let inputTokens = 0;
  let outputTokens = 0;
  const save = (patch: Partial<typeof agentRuns.$inferInsert>) =>
    db
      .update(agentRuns)
      .set({ steps, inputTokens, outputTokens, ...patch })
      .where(eq(agentRuns.id, id));

  try {
    const report: { value?: AnalystReport } = {};
    const analyst = await runAgent({
      system: analystSystem(brand),
      prompt:
        `Today is ${today} (UTC). Analyse the period ${range.from} to ${range.to} and compare it with the period before. ` +
        `What is working, what is not, why, and what should we change to get more qualified enquiries at or below target? ${languageLine(lang)}`,
      tools: [...dataTools(db), submitTool("submit_report", "Submit the finished analysis.", REPORT_INPUT, analystReportSchema, report)],
      effort: "high",
      maxTurns: 24,
      maxTokens: 32_000,
    });
    steps = analyst.steps.map((s) => ({ ...s, tool: `analyst:${s.tool}` }));
    inputTokens += analyst.inputTokens;
    outputTokens += analyst.outputTokens;
    if (!report.value) throw new AgentError("The analyst finished without submitting a report.");
    await save({ report: report.value });

    const review: { value?: CriticReview } = {};
    const critic = await runAgent({
      system: criticSystem(brand),
      prompt:
        `Today is ${today} (UTC). Here is the analyst's report on ${range.from} to ${range.to}. Check it against the data and review every recommendation. ${languageLine(lang)}\n\n` +
        JSON.stringify(report.value, null, 1),
      tools: [...dataTools(db), submitTool("submit_review", "Submit the finished review.", REVIEW_INPUT, criticReviewSchema, review)],
      effort: "medium",
      maxTurns: 16,
      maxTokens: 16_000,
    });
    steps = [...steps, ...critic.steps.map((s) => ({ ...s, tool: `critic:${s.tool}` }))];
    inputTokens += critic.inputTokens;
    outputTokens += critic.outputTokens;
    await save({ review: review.value ?? null, status: "succeeded", finishedAt: new Date().toISOString() });
  } catch (err) {
    if (err instanceof AgentError) {
      steps = [...steps, ...err.steps];
      inputTokens += err.inputTokens;
      outputTokens += err.outputTokens;
    }
    console.error("[agent] analysis failed", err);
    await save({ status: "failed", error: (err instanceof Error ? err.message : String(err)).slice(0, 500), finishedAt: new Date().toISOString() });
  }
}

export async function listAnalyses(db: Db, limit = 12) {
  await closeStale(db);
  return db.select().from(agentRuns).orderBy(desc(agentRuns.createdAt)).limit(limit);
}

export async function getAnalysis(db: Db, id: string) {
  const [row] = await db.select().from(agentRuns).where(eq(agentRuns.id, id)).limit(1);
  return row ?? null;
}
