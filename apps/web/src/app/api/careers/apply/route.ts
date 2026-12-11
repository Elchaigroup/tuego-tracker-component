import { createHash } from "node:crypto";
import { getDb } from "@/db/client";
import { env } from "@/lib/env";
import { careersUrl, isHr, MAX_CV_BYTES } from "@/lib/hr";
import { saveApplication } from "@/server/hr/applicants";
import { checkRateLimit } from "@/server/rate-limit";

export const dynamic = "force-dynamic";

// Public: the careers site's application form.
export async function POST(req: Request) {
  if (!isHr()) return new Response("Not found", { status: 404 });
  try {
    if (Number(req.headers.get("content-length") ?? 0) > MAX_CV_BYTES + 512 * 1024) return Response.json({ error: "Your CV is too large. The limit is 8 MB." }, { status: 413 });
    const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0]!.trim() || "unknown";
    const key = createHash("sha256").update(`${env.ipHashSalt()}:${ip}`).digest("hex").slice(0, 32);
    const rl = await checkRateLimit(getDb(), `apply:${key}`, [{ windowSeconds: 60, limit: env.ingestPerMinute() }, { windowSeconds: 3600, limit: env.ingestPerHour() }]);
    if (!rl.allowed) return Response.json({ error: "Too many tries. Please wait a few minutes." }, { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } });
    let fd: FormData;
    try {
      fd = await req.formData();
    } catch {
      return Response.json({ error: "Please check the form and try again." }, { status: 400 });
    }
    const r = await saveApplication(getDb(), fd, [new URL(careersUrl()).hostname]);
    return r.ok ? Response.json({ ok: true }) : Response.json({ error: r.error }, { status: r.status });
  } catch (err) {
    console.error("application failed", err);
    return Response.json({ error: "Something went wrong on our side. Please try again." }, { status: 500 });
  }
}
