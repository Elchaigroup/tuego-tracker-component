import { and, desc, eq, gte, lte } from "drizzle-orm";
import { createGa4Connector, parseServiceAccountKey, type AnalyticsConnector } from "@tuego/connectors";
import { type DateRange, type JobRecord, type JobTrigger } from "@tuego/core";
import type { Db } from "@/db/client";
import { jobs, siteTrafficDaily } from "@/db/schema";
import { brandEnv, DEFAULT_BRAND, type BrandId } from "@/lib/brands";
import { env } from "@/lib/env";

export type AnalyticsFactory = (brand: BrandId) => AnalyticsConnector | null;

/** The brand's GA4 property: GA4_PROPERTY_ID for TUEGO, CAV_GA4_PROPERTY_ID for Center AI Vision. One service account serves all. */
export const ga4PropertyFor = (brand: BrandId) => brandEnv(brand, "GA4_PROPERTY_ID");

export const ga4FromEnv: AnalyticsFactory = (brand) => {
  const property = ga4PropertyFor(brand);
  const raw = env.ga4ServiceAccountKey();
  if (!property || !raw) return null;
  return createGa4Connector({ propertyId: property, serviceAccount: parseServiceAccountKey(raw) });
};

export type Ga4State = "connected" | "not_configured" | "disabled" | "error";

export interface Ga4Status {
  state: Ga4State;
  propertyId: string;
  serviceAccountEmail: string | null;
  keyError: string | null;
  lastJob: JobRecord | null;
}

export async function ga4Status(db: Db, brand: BrandId = DEFAULT_BRAND): Promise<Ga4Status> {
  let email: string | null = null;
  let keyError: string | null = null;
  const raw = env.ga4ServiceAccountKey();
  if (raw) {
    try {
      email = parseServiceAccountKey(raw).client_email;
    } catch (err) {
      keyError = err instanceof Error ? err.message : String(err);
    }
  }
  const [last] = await db.select().from(jobs).where(eq(jobs.kind, "analytics_sync")).orderBy(desc(jobs.createdAt)).limit(1);
  const lastJob = (last as JobRecord | undefined) ?? null;
  const state: Ga4State = !env.ga4Enabled()
    ? "disabled"
    : !ga4PropertyFor(brand) || !email
      ? "not_configured"
      : lastJob?.status === "failed"
        ? "error"
        : "connected";
  return { state, propertyId: ga4PropertyFor(brand), serviceAccountEmail: email, keyError, lastJob };
}

/** Pulls GA4 traffic for the range, replacing that window, and records an analytics_sync job. */
export async function syncAnalytics(
  db: Db,
  range: DateRange,
  trigger: JobTrigger,
  actor?: string,
  factory: AnalyticsFactory = ga4FromEnv,
  brand: BrandId = DEFAULT_BRAND,
): Promise<JobRecord> {
  const property = ga4PropertyFor(brand);
  const [job] = await db
    .insert(jobs)
    .values({ kind: "analytics_sync", status: "running", trigger, params: { source: "ga4", propertyId: property, range }, startedAt: new Date().toISOString(), createdBy: actor ?? null })
    .returning();
  const finish = async (status: "succeeded" | "failed" | "skipped", result: unknown, error: string | null) => {
    const [row] = await db.update(jobs).set({ status, result, error, finishedAt: new Date().toISOString() }).where(eq(jobs.id, job!.id)).returning();
    return row as JobRecord;
  };
  if (!env.ga4Enabled()) return finish("skipped", null, "GA4 is switched off");
  let connector: AnalyticsConnector | null;
  try {
    connector = factory(brand);
  } catch (err) {
    return finish("failed", null, `GA4_SERVICE_ACCOUNT_KEY is not valid: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (!connector) return finish("skipped", null, `${brand === DEFAULT_BRAND ? "" : `${brand.toUpperCase()}_`}GA4_PROPERTY_ID or GA4_SERVICE_ACCOUNT_KEY is not set`);
  try {
    const rows = await connector.fetchDailyTraffic(range);
    const now = new Date().toISOString();
    const byKey = new Map<string, typeof siteTrafficDaily.$inferInsert>();
    for (const r of rows) {
      const k = { utmCampaign: r.utmCampaign ?? "", utmSource: r.utmSource ?? "", utmMedium: r.utmMedium ?? "", utmContent: r.utmContent ?? "" };
      const key = [r.date, k.utmCampaign, k.utmSource, k.utmMedium, k.utmContent].join("|");
      const row = byKey.get(key);
      if (row) {
        row.sessions = (row.sessions ?? 0) + r.sessions;
        row.engagedSessions = (row.engagedSessions ?? 0) + r.engagedSessions;
        row.totalUsers = (row.totalUsers ?? 0) + r.totalUsers;
        row.keyEvents = (row.keyEvents ?? 0) + r.keyEvents;
      } else {
        byKey.set(key, { propertyId: property, date: r.date, ...k, sessions: r.sessions, engagedSessions: r.engagedSessions, totalUsers: r.totalUsers, keyEvents: r.keyEvents, jobId: job!.id, syncedAt: now });
      }
    }
    await db.transaction(async (tx) => {
      await tx
        .delete(siteTrafficDaily)
        .where(and(eq(siteTrafficDaily.propertyId, property), eq(siteTrafficDaily.isSample, false), gte(siteTrafficDaily.date, range.from), lte(siteTrafficDaily.date, range.to)));
      const values = [...byKey.values()];
      for (let i = 0; i < values.length; i += 500) await tx.insert(siteTrafficDaily).values(values.slice(i, i + 500));
    });
    return finish("succeeded", { source: "ga4", range, rows: rows.length }, null);
  } catch (err) {
    return finish("failed", null, (err instanceof Error ? err.message : String(err)).slice(0, 2000));
  }
}
