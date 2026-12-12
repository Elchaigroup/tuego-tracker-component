import { after } from "next/server";
import { getDb } from "@/db/client";
import { morningAnalysisBrands } from "@/lib/brands";
import { refreshCompanies } from "@/server/companies";
import { env } from "@/lib/env";
import { executeAnalysis, startAnalysis } from "@/server/agent/analyst";
import { translateRunEverywhere } from "@/server/agent/translate";

// The morning analysis: deploy/cron-agent.sh calls this once a day, after the sync, with "Authorization: Bearer $CRON_SECRET".
export const dynamic = "force-dynamic";
export const maxDuration = 900;

export async function GET(req: Request) {
  const secret = env.cronSecret();
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const sp = new URL(req.url).searchParams;
  const lang = sp.get("lang") === "it" ? "it" : "en";
  // ?brand=cav for one brand; otherwise every brand with the morning analysis on. They run one after another after the response.
  await refreshCompanies(true);
  const brands = morningAnalysisBrands(sp.get("brand"));
  const results = [];
  const started: { brand: (typeof brands)[number]; id: string }[] = [];
  for (const brand of brands) {
    const res = await startAnalysis(getDb(brand), { lang, trigger: "cron", by: "cron" });
    results.push(res.ok ? { brand, started: true, id: res.id } : { brand, started: false, reason: res.reason });
    if (res.ok) started.push({ brand, id: res.id });
  }
  after(async () => {
    for (const s of started) {
      await executeAnalysis(getDb(s.brand), s.id, s.brand);
      await translateRunEverywhere(getDb(s.brand), s.id, lang);
    }
  });
  return Response.json({ results });
}
