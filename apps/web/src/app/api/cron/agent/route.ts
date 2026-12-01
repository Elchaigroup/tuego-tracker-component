import { after } from "next/server";
import { getDb } from "@/db/client";
import { COMMERCIAL_BRANDS, isBrandId } from "@/lib/brands";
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
  // ?brand=cav for one brand; every brand otherwise. The analyses run one after another after the response.
  const wanted = sp.get("brand");
  // Recruiting is left out: the analyst is written for enquiries and the commercial benchmark.
  const brands = (isBrandId(wanted) ? [wanted] : COMMERCIAL_BRANDS.map((b) => b.id)).filter((b) => b !== "recruiting");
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
