import { createHash } from "node:crypto";
import { getDb } from "@/db/client";
import { hrVisits } from "@/db/hr-schema";
import { env } from "@/lib/env";
import { careersUrl, cleanTag, isHr, sourceOf } from "@/lib/hr";
import { getJobBySlug } from "@/server/hr/jobs";
import { checkRateLimit } from "@/server/rate-limit";

export const dynamic = "force-dynamic";

// Public: counts an arrival, a job page opened or a form started. Stores only that, the job and the link's tags, nothing about the visitor.
export async function POST(req: Request) {
  if (!isHr()) return new Response("Not found", { status: 404 });
  const ua = req.headers.get("user-agent") ?? "";
  const none = new Response(null, { status: 204 });
  if (!ua || /bot|crawl|spider|preview|facebookexternalhit|headless/i.test(ua)) return none;
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0]!.trim() || "unknown";
  const key = createHash("sha256").update(`${env.ipHashSalt()}:${ip}`).digest("hex").slice(0, 32);
  const rl = await checkRateLimit(getDb(), `visit:${key}`, [{ windowSeconds: 60, limit: 60 }]);
  if (!rl.allowed) return none;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const kind = body?.kind === "visit" || body?.kind === "start" ? body.kind : "job";
  const found = typeof body?.job === "string" && body.job ? await getJobBySlug(getDb(), body.job) : null;
  const job = found?.status === "open" ? found : null;
  if (!body || (kind !== "visit" && !job)) return none;
  const referrer = typeof body.referrer === "string" ? body.referrer.slice(0, 500) : "";
  const source = sourceOf({ utmSource: cleanTag(body.utm_source), referrer }, [new URL(careersUrl()).hostname]);
  await getDb().insert(hrVisits).values({ jobId: job?.id ?? null, kind, source, utmCampaign: cleanTag(body.utm_campaign), utmContent: cleanTag(body.utm_content) });
  return none;
}
