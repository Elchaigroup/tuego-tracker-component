import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import type { Db } from "@/db/client";
import * as schema from "@/db/schema";

/** A fresh in-memory Postgres (PGlite) with the real migrations applied. */
export async function testDb(): Promise<{ db: Db; close: () => Promise<void> }> {
  const client = new PGlite();
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: fileURLToPath(new URL("../drizzle", import.meta.url)) });
  return { db: db as unknown as Db, close: () => client.close() };
}

export const SITE_KEY = "tsk_test_key";
export const ORIGIN = "https://tuego.ai";
export const PREVIEW_PATTERN = "https://tuego-marketing-page-*-info-17855782s-projects.vercel.app";

export async function seedSite(db: Db) {
  const [site] = await db
    .insert(schema.sites)
    .values({ slug: "tuego.ai", name: "TUEGO", siteKey: SITE_KEY, allowedOrigins: [ORIGIN, "https://www.tuego.ai", PREVIEW_PATTERN] })
    .returning();
  return site!;
}

export function payload(over: Record<string, unknown> = {}, fields: Record<string, unknown> = {}) {
  return {
    submission_id: crypto.randomUUID(),
    submitted_at: "2026-11-20T09:30:00.000Z",
    site: "tuego.ai",
    form: "walkthrough",
    fields: {
      full_name: "Sample Person",
      work_email: "sample.person@example.com",
      company: "Sample Co",
      role: "COO",
      city: "dubai",
      company_size: "51-200",
      workflow: "operations",
      improve: "Approvals for AI agents",
      phone: "",
      ...fields,
    },
    attribution: {
      utm_source: "linkedin",
      utm_medium: "paid_social",
      utm_campaign: "tuego_launch",
      utm_content: "video_a",
      utm_term: "",
      li_fat_id: "",
      gclid: "",
      fbclid: "",
      referrer: "https://www.linkedin.com/",
      landing_url: "https://tuego.ai/walkthrough?utm_campaign=tuego_launch",
    },
    consent: { analytics: true, marketing: true },
    honeypot: "",
    ...over,
  };
}

export function post(body: unknown, headers: Record<string, string> = {}) {
  return new Request("http://localhost/api/ingest/enquiries", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Site-Key": SITE_KEY, Origin: ORIGIN, "X-Forwarded-For": "203.0.113.7", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}
