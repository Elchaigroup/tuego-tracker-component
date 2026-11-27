"use server";

import { after } from "next/server";
import { redirect } from "next/navigation";
import type { Locale } from "@tuego/ui";
import { brandDb } from "@/lib/brand";
import { getLocale } from "@/lib/i18n";
import { requireUser } from "@/lib/session";
import { lastDays } from "@/server/reporting";
import { executeAnalysis, startAnalysis } from "@/server/agent/analyst";
import { executeQuestion, startQuestion } from "@/server/agent/ask";
import { translateQuestionEverywhere, translateRunEverywhere } from "@/server/agent/translate";

const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const langOf = async (v: FormDataEntryValue | null): Promise<Locale> => (v === "it" || v === "en" ? v : await getLocale());

/** Starts an analysis and returns at once; the agents work after the response, and the page refreshes until done. */
export async function runAnalysisAction(form: FormData) {
  const user = await requireUser();
  const { db, brandId } = await brandDb();
  const days = Math.min(Math.max(Number(form.get("days")) || 30, 7), 180);
  // Written in the reader's language, then translated into the others so the EN / IT switch covers it.
  const lang = await langOf(form.get("lang"));
  const res = await startAnalysis(db, { range: lastDays(days), lang, trigger: "manual", by: user.email });
  if (!res.ok) redirect(`/insights?error=${res.reason}`);
  after(async () => {
    await executeAnalysis(db, res.id, brandId);
    await translateRunEverywhere(db, res.id, lang);
  });
  redirect(`/insights?run=${res.id}`);
}

export async function askAction(form: FormData) {
  const user = await requireUser();
  const { db, brandId } = await brandDb();
  const from = form.get("from");
  const to = form.get("to");
  const range = isDate(from) && isDate(to) && from <= to ? { from, to } : lastDays(30);
  const lang = await langOf(form.get("lang"));
  const res = await startQuestion(db, { question: String(form.get("question") ?? ""), range, lang, by: user.email });
  const back = new URLSearchParams({ from: range.from, to: range.to });
  if (!res.ok) redirect(`/ask?${back}&error=${res.reason}`);
  after(async () => {
    await executeQuestion(db, res.id, brandId);
    await translateQuestionEverywhere(db, res.id, lang);
  });
  redirect(`/ask?${back}#latest`);
}
