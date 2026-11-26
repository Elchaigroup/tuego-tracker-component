import { after } from "next/server";
import { getDb } from "@/db/client";
import { env } from "@/lib/env";
import { executeAnalysis, startAnalysis } from "@/server/agent/analyst";

// The morning analysis: deploy/cron-agent.sh calls this once a day, after the sync, with "Authorization: Bearer $CRON_SECRET".
export const dynamic = "force-dynamic";
export const maxDuration = 900;

export async function GET(req: Request) {
  const secret = env.cronSecret();
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const lang = new URL(req.url).searchParams.get("lang") === "it" ? "it" : "en";
  const db = getDb();
  const res = await startAnalysis(db, { lang, trigger: "cron", by: "cron" });
  if (!res.ok) return Response.json({ started: false, reason: res.reason });
  after(() => executeAnalysis(db, res.id));
  return Response.json({ started: true, id: res.id });
}
