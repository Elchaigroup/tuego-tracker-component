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
      work_email: "sample.person@acme.ae",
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

/**
 * A fresh in-memory Postgres with the migrations applied in a brand schema (e.g. `cav`), the way scripts/migrate.ts
 * does it on deploy: foreign keys re-pointed from "public" to the schema, its own drizzle_<schema> history.
 */
export async function testBrandDb(schemaName: string): Promise<{ db: Db; client: PGlite; close: () => Promise<void> }> {
  const { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const path = await import("node:path");
  const folder = fileURLToPath(new URL("../drizzle", import.meta.url));
  const dir = mkdtempSync(path.join(tmpdir(), `migrations-${schemaName}-`));
  cpSync(folder, dir, { recursive: true });
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql"))) {
    const file = path.join(dir, f);
    writeFileSync(file, readFileSync(file, "utf8").replaceAll('"public".', `"${schemaName}".`));
  }
  const client = new PGlite();
  await client.exec(`create schema "${schemaName}"; set search_path to "${schemaName}"`);
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: dir, migrationsSchema: `drizzle_${schemaName}` });
  rmSync(dir, { recursive: true, force: true });
  return { db: db as unknown as Db, client, close: () => client.close() };
}

export const CAV_SITE_KEY = "tsk_cav_test_key";
export const CAV_ORIGIN = "https://centeraivision.com";

export async function seedCavSite(db: Db) {
  const [site] = await db
    .insert(schema.sites)
    .values({ slug: "centeraivision.com", name: "Center AI Vision", siteKey: CAV_SITE_KEY, allowedOrigins: [CAV_ORIGIN] })
    .returning();
  return site!;
}

/** Center AI Vision's GPU capacity request. */
export function gpuPayload(over: Record<string, unknown> = {}, fields: Record<string, unknown> = {}) {
  return {
    submission_id: crypto.randomUUID(),
    submitted_at: "2026-11-21T08:00:00.000Z",
    site: "centeraivision.com",
    form: "gpu_capacity",
    fields: {
      full_name: "Omar Nasser",
      work_email: "omar.nasser@uni.ac.ae",
      company: "Khalifa University",
      org_type: "university",
      gpu: "H200",
      gpu_count: 100,
      duration: "1–3 months",
      start: "2027-01",
      notes: "Fine-tuning a 70B model",
      phone: "",
      ...fields,
    },
    attribution: {
      utm_source: "google",
      utm_medium: "cpc",
      utm_campaign: "cav_gpu_capacity",
      landing_url: "https://centeraivision.com/gpu?utm_campaign=cav_gpu_capacity",
    },
    consent: { analytics: true, marketing: false },
    honeypot: "",
    ...over,
  };
}

/**
 * An NFC buyer request stored as a full enquiry before ingest stopped accepting one, written straight to the tables
 * the way ingest stored it then (contact plus enquiry). Ingest now refuses `buyer_request`, so this is the only way to
 * cover how such rows are still listed, shown and reported. Synthetic values only.
 */
export async function storeBuyerEnquiry(
  db: Db,
  site: { id: string; slug: string },
  over: Partial<typeof schema.enquiries.$inferInsert> = {},
) {
  const workEmail = over.workEmail ?? `synthetic.buyer.${crypto.randomUUID()}@nfc-test.ae`;
  const submittedAt = over.submittedAt ?? "2026-12-20T08:00:00.000Z";
  const [contact] = await db
    .insert(schema.contacts)
    .values({ emailNormalized: workEmail.toLowerCase(), email: workEmail, fullName: "", company: "", role: "", firstSeenAt: submittedAt, lastSeenAt: submittedAt, enquiryCount: 1 })
    .returning();
  const [enquiry] = await db
    .insert(schema.enquiries)
    .values({
      submissionId: crypto.randomUUID(),
      siteId: site.id,
      siteLabel: site.slug,
      contactId: contact!.id,
      form: "buyer_request",
      submittedAt,
      receivedAt: submittedAt,
      fullName: "",
      workEmail,
      company: "",
      role: null,
      details: {
        kind: "buyer_request",
        make_and_model: "Synthetic Car 1",
        model_year_from: null,
        model_year_to: null,
        maximum_mileage_km: null,
        spec_region: null,
        budget_amount: null,
        budget_currency: null,
        delivery_country: null,
      },
      consentAnalytics: false,
      consentMarketing: false,
      ...over,
    })
    .returning();
  return { contact: contact!, enquiry: enquiry! };
}
