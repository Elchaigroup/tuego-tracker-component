import "server-only";
import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import type { DateRange } from "@tuego/core";
import type { Locale } from "@tuego/ui";
import type { Db } from "@/db/client";
import { agentQuestions } from "@/db/schema";
import { brandById, DEFAULT_BRAND, type Brand, type BrandId } from "@/lib/brands";
import { env } from "@/lib/env";
import { AgentError, runAgent } from "./engine";
import { dataTools, definitions } from "./tools";

// "Ask": anyone with a doubt about a number asks in plain words; the agent looks the figures up with the
// same read-only tools and explains where the number comes from and how it is calculated.

const system = (brand: Brand) => `You answer questions from the ${brand.name} team about the numbers in the tracker (paid ads, site traffic, enquiries) for ${brand.about}, and about what to do next.

How to answer:
- Look the figures up with the tools first; never guess a number. If the question names no period, use the period given with the question.
- Lead with the direct answer in one or two sentences, then show the working: which figures, from which source and period, and the calculation (for example "CPC = AED 2,678.66 spend ÷ 48 clicks = AED 55.81").
- When someone doubts a number or sees a different figure elsewhere (an ad platform, GA4), explain the likely reason from the facts: time zones, sync timing, platform revisions, paid-only versus all-source counts, test/spam exclusions, attribution by utm_campaign. Check get_ad_rows or get_setup_and_sync to confirm rather than speculate.
- If the data cannot answer it, say so plainly and say what would (a tag, a sync, a reviewer action).
- Be concise. Plain text: short paragraphs, "- " bullet lists, **bold** for the key figure. No tables, no headings, no code blocks.

${definitions(brand)}`;

export type AskStart = { ok: true; id: string } | { ok: false; reason: "not_configured" | "daily_limit" | "empty" };

export async function startQuestion(db: Db, opts: { question: string; range: DateRange; lang: Locale; by: string | null }): Promise<AskStart> {
  const question = opts.question.trim().slice(0, 2000);
  if (!question) return { ok: false, reason: "empty" };
  if (!env.anthropicApiKey()) return { ok: false, reason: "not_configured" };
  const [{ n }] = (await db
    .select({ n: sql<number>`count(*)::int` })
    .from(agentQuestions)
    .where(gte(agentQuestions.createdAt, sql`date_trunc('day', now() at time zone 'utc') at time zone 'utc'`))) as [{ n: number }];
  if (n >= env.agentQuestionsPerDay()) return { ok: false, reason: "daily_limit" };
  const [row] = await db
    .insert(agentQuestions)
    .values({ question, lang: opts.lang, rangeFrom: opts.range.from, rangeTo: opts.range.to, model: env.agentModel(), askedBy: opts.by })
    .returning({ id: agentQuestions.id });
  return { ok: true, id: row!.id };
}

export async function executeQuestion(db: Db, id: string, brandId: BrandId = DEFAULT_BRAND): Promise<void> {
  const [q] = await db.select().from(agentQuestions).where(eq(agentQuestions.id, id)).limit(1);
  if (!q) return;
  const today = new Date().toISOString().slice(0, 10);
  // Earlier answers give context for follow-ups ("and last month?").
  const earlier = await db
    .select({ question: agentQuestions.question, answer: agentQuestions.answer })
    .from(agentQuestions)
    .where(and(eq(agentQuestions.status, "succeeded"), lt(agentQuestions.createdAt, q.createdAt), gte(agentQuestions.createdAt, sql`now() - interval '2 hours'`)))
    .orderBy(desc(agentQuestions.createdAt))
    .limit(3);
  const context = earlier.length
    ? `Recent questions in this session, oldest first, for context:\n${earlier
        .reverse()
        .map((e) => `Q: ${e.question}\nA: ${(e.answer ?? "").slice(0, 1500)}`)
        .join("\n\n")}\n\n`
    : "";
  const language = q.lang === "it" ? "Answer in Italian." : "Answer in English.";
  try {
    const res = await runAgent({
      system: system(brandById(brandId)),
      prompt: `${context}Today is ${today} (UTC). The period on screen is ${q.rangeFrom} to ${q.rangeTo}. ${language}\n\nQuestion: ${q.question}`,
      tools: dataTools(db),
      effort: "medium",
      maxTurns: 14,
      maxTokens: 8_000,
    });
    await db
      .update(agentQuestions)
      .set({ answer: res.text || "—", status: "succeeded", steps: res.steps, inputTokens: res.inputTokens, outputTokens: res.outputTokens, finishedAt: new Date().toISOString() })
      .where(eq(agentQuestions.id, id));
  } catch (err) {
    console.error("[agent] question failed", err);
    const e = err instanceof AgentError ? err : null;
    await db
      .update(agentQuestions)
      .set({
        status: "failed",
        error: (err instanceof Error ? err.message : String(err)).slice(0, 500),
        steps: e?.steps ?? null,
        inputTokens: e?.inputTokens ?? 0,
        outputTokens: e?.outputTokens ?? 0,
        finishedAt: new Date().toISOString(),
      })
      .where(eq(agentQuestions.id, id));
  }
}

export async function listQuestions(db: Db, limit = 30) {
  await db
    .update(agentQuestions)
    .set({ status: "failed", error: "Interrupted (server restarted).", finishedAt: new Date().toISOString() })
    .where(and(eq(agentQuestions.status, "running"), lt(agentQuestions.createdAt, sql`now() - interval '15 minutes'`)));
  return db.select().from(agentQuestions).orderBy(desc(agentQuestions.createdAt)).limit(limit);
}
