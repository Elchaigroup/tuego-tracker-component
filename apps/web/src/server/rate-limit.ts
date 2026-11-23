import { lt, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { rateLimits } from "@/db/schema";

export interface RateLimitRule {
  windowSeconds: number;
  limit: number;
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

/** Fixed-window counters stored in Postgres, so the limit holds across serverless instances. */
export async function checkRateLimit(db: Db, key: string, rules: RateLimitRule[], now = new Date()): Promise<RateLimitResult> {
  let retryAfter = 0;
  for (const rule of rules) {
    const windowMs = rule.windowSeconds * 1000;
    const start = new Date(Math.floor(now.getTime() / windowMs) * windowMs);
    const [row] = await db
      .insert(rateLimits)
      .values({ key: `${key}:${rule.windowSeconds}`, windowStart: start.toISOString(), count: 1 })
      .onConflictDoUpdate({
        target: [rateLimits.key, rateLimits.windowStart],
        set: { count: sql`${rateLimits.count} + 1` },
      })
      .returning({ count: rateLimits.count });
    if ((row?.count ?? 0) > rule.limit) {
      retryAfter = Math.max(retryAfter, Math.ceil((start.getTime() + windowMs - now.getTime()) / 1000));
    }
  }
  return { allowed: retryAfter === 0, retryAfterSeconds: retryAfter };
}

export async function pruneRateLimits(db: Db, olderThanHours = 24): Promise<void> {
  const cutoff = new Date(Date.now() - olderThanHours * 3600_000).toISOString();
  await db.delete(rateLimits).where(lt(rateLimits.windowStart, cutoff));
}
