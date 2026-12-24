import { eq, sql } from "drizzle-orm";
import {
  ingestPayloadSchema,
  isHoneypotFilled,
  looksLikeTestSubmission,
  normaliseEmail,
  type EnquiryDetails,
  type EnquiryPayload,
  type IngestResponse,
} from "@tuego/core";
import type { Db } from "@/db/client";
import { contacts, enquiries, sites } from "@/db/schema";
import { sha256 } from "@/lib/crypto";
import { env } from "@/lib/env";
import { checkRateLimit } from "./rate-limit";
import { storeReportingRecord } from "./reporting-records";

type Site = typeof sites.$inferSelect;

const MAX_BODY_BYTES = 32 * 1024;
const ALLOWED_HEADERS = "Content-Type, X-Site-Key, Accept";

// ---------- CORS ----------

function corsHeaders(origin: string | null): Record<string, string> {
  if (!origin) return { Vary: "Origin" };
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": ALLOWED_HEADERS,
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

export type OriginMatch = "exact" | "pattern" | null;

/**
 * Allowed origins are exact (https://www.tuego.ai) or a pattern with one or more `*`
 * (https://tuego-marketing-page-*-team.vercel.app). A `*` matches letters, digits and hyphens only,
 * never a dot or slash, so a pattern cannot be widened to another domain. Pattern matches are test traffic.
 */
export function matchOrigin(allowed: string[], origin: string): OriginMatch {
  const o = origin.toLowerCase();
  let pattern = false;
  for (const raw of allowed) {
    const a = raw.replace(/\/$/, "").toLowerCase();
    if (!a.includes("*")) {
      if (a === o) return "exact";
      continue;
    }
    const re = new RegExp(`^${a.split("*").map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[a-z0-9-]+")}$`);
    if (re.test(o)) pattern = true;
  }
  return pattern ? "pattern" : null;
}

const originAllowed = (site: Pick<Site, "allowedOrigins">, origin: string) => matchOrigin(site.allowedOrigins, origin) !== null;

function json(body: unknown, status: number, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers },
  });
}

/**
 * Preflight. Browsers do not send X-Site-Key on OPTIONS, so allow any origin that some active site lists;
 * the POST then checks the origin against the site its key belongs to.
 */
export async function handleIngestOptions(dbs: Db | Db[], req: Request): Promise<Response> {
  const origin = req.headers.get("origin");
  if (!origin) return new Response(null, { status: 204, headers: { Allow: "POST, OPTIONS" } });
  const rows = (
    await Promise.all((Array.isArray(dbs) ? dbs : [dbs]).map((db) => db.select({ allowedOrigins: sites.allowedOrigins }).from(sites).where(eq(sites.active, true))))
  ).flat();
  if (!rows.some((s) => originAllowed(s, origin))) {
    return new Response(null, { status: 403, headers: { Vary: "Origin" } });
  }
  return new Response(null, { status: 204, headers: corsHeaders(origin) });
}

// ---------- POST ----------

export interface IngestMeta {
  ip: string | null;
  userAgent: string | null;
  now?: Date;
  /** Browser Origin header. */
  origin?: string | null;
  /** Request came from a wildcard (preview) origin. */
  isTest?: boolean;
}

export function clientIp(req: Request): string | null {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]!.trim();
  return req.headers.get("x-real-ip");
}

/** `dbs`: one database per brand. The site key says which brand's site (and so which database) the enquiry is for. */
export async function handleIngestPost(dbs: Db | Db[], req: Request): Promise<Response> {
  const origin = req.headers.get("origin");
  const siteKey = req.headers.get("x-site-key")?.trim();
  if (!siteKey) return json({ error: "missing_site_key" }, 401, { Vary: "Origin" });

  let db: Db | undefined;
  let site: Site | undefined;
  for (const d of Array.isArray(dbs) ? dbs : [dbs]) {
    [site] = await d.select().from(sites).where(eq(sites.siteKey, siteKey)).limit(1);
    if (site) {
      db = d;
      break;
    }
  }
  if (!db) return json({ error: "unknown_site_key" }, 401, { Vary: "Origin" });
  if (!site || !site.active) return json({ error: "unknown_site_key" }, 401, { Vary: "Origin" });
  // Requests without an Origin header come from servers or tools (curl), not browsers; CORS does not apply.
  const originMatch = origin ? matchOrigin(site.allowedOrigins, origin) : null;
  if (origin && !originMatch) return json({ error: "origin_not_allowed" }, 403, { Vary: "Origin" });
  const cors = corsHeaders(origin);

  const ip = clientIp(req);
  const ipHash = ip ? sha256(`${env.ipHashSalt()}:${ip}`) : "unknown";
  const limit = await checkRateLimit(db, `ingest:${site.id}:${ipHash}`, [
    { windowSeconds: 60, limit: env.ingestPerMinute() },
    { windowSeconds: 3600, limit: env.ingestPerHour() },
  ]);
  if (!limit.allowed) {
    return json({ error: "rate_limited" }, 429, { ...cors, "Retry-After": String(limit.retryAfterSeconds) });
  }

  const text = await req.text();
  if (text.length > MAX_BODY_BYTES) return json({ error: "payload_too_large" }, 413, cors);
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return json({ error: "invalid_json" }, 400, cors);
  }
  const parsed = ingestPayloadSchema.safeParse(raw);
  if (!parsed.success) {
    return json(
      {
        error: "invalid_payload",
        issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      },
      400,
      cors,
    );
  }

  if (parsed.data.form === "buyer_request_count") {
    // NFC's minimum buyer-request record: its own table, no contact (docs/ingest-contract.md).
    const stored = await storeReportingRecord(db, site, parsed.data, { isTest: originMatch === "pattern" });
    if (stored.outcome === "conflict") return json({ error: "immutable_field_changed", fields: stored.fields }, 409, cors);
    return json(stored.result, stored.outcome === "created" ? 201 : 200, cors);
  }

  const { result, created } = await ingestEnquiry(db, site, parsed.data, {
    origin,
    isTest: originMatch === "pattern",
    ip: ipHash,
    userAgent: req.headers.get("user-agent"),
  });
  return json(result, created ? 201 : 200, cors);
}

class ReplayDetected extends Error {}

/**
 * Store one enquiry. Idempotent on submission_id: a replay returns the stored result and creates nothing.
 * Upserts the contact on the normalised work email and links the enquiry to it.
 * `meta.ip` must already be hashed.
 */
export async function ingestEnquiry(
  db: Db,
  site: Pick<Site, "id">,
  p: EnquiryPayload,
  meta: IngestMeta,
): Promise<{ result: IngestResponse; created: boolean }> {
  const existing = await findBySubmission(db, p.submission_id);
  if (existing) return { result: existing, created: false };

  const isSpam = isHoneypotFilled(p);
  // Preview-site traffic, or a QA submission (test email domain, "QA test" as the name).
  const isTest = meta.isTest === true || looksLikeTestSubmission(p.fields);
  // Spam and test records never change a real contact's details or its enquiry count.
  const isNoise = isSpam || isTest;
  const f = p.fields;
  // The form-specific columns: TUEGO's walkthrough fills role/city/size/workflow; the other forms leave those null
  // (role is optional) and store what they ask for in `details`.
  const none = { city: null, companySize: null, workflow: null, improve: null };
  const formFields =
    p.form === "walkthrough"
      ? {
          role: p.fields.role,
          city: p.fields.city,
          companySize: p.fields.company_size,
          workflow: p.fields.workflow,
          improve: p.fields.improve,
          details: null,
        }
      : p.form === "gpu_capacity"
        ? {
            ...none,
            role: p.fields.role,
            details: {
              org_type: p.fields.org_type,
              gpu: p.fields.gpu,
              gpu_count: p.fields.gpu_count,
              duration: p.fields.duration,
              start: p.fields.start,
              notes: p.fields.notes,
            } satisfies EnquiryDetails,
          }
        : p.form === "pilot_application"
          ? {
              ...none,
              role: null,
              details: {
                kind: "pilot_application",
                licence_emirate: p.fields.licence_emirate,
                cars_in_stock: p.fields.cars_in_stock,
                test_car: p.fields.test_car,
              } satisfies EnquiryDetails,
            }
          : {
              ...none,
              role: null,
              details: {
                kind: "buyer_request",
                make_and_model: p.fields.make_and_model,
                model_year_from: p.fields.model_year_from,
                model_year_to: p.fields.model_year_to,
                maximum_mileage_km: p.fields.maximum_mileage_km,
                spec_region: p.fields.spec_region,
                budget_amount: p.fields.budget_amount,
                budget_currency: p.fields.budget_currency,
                delivery_country: p.fields.delivery_country,
              } satisfies EnquiryDetails,
            };
  const now = (meta.now ?? new Date()).toISOString();
  const emailNormalized = normaliseEmail(f.work_email);

  try {
    const result = await db.transaction(async (tx) => {
      const [contact] = await tx
        .insert(contacts)
        .values({
          emailNormalized,
          email: f.work_email.trim(),
          fullName: f.full_name,
          company: f.company,
          // contacts.role is required; a GPU capacity request may come without one.
          role: formFields.role ?? "",
          phone: f.phone,
          firstSeenAt: now,
          lastSeenAt: now,
          enquiryCount: isNoise ? 0 : 1,
        })
        .onConflictDoUpdate({
          target: contacts.emailNormalized,
          // Spam never overwrites a real contact's details.
          set: isNoise
            ? { lastSeenAt: sql`greatest(${contacts.lastSeenAt}, excluded.last_seen_at)` }
            : {
                email: sql`excluded.email`,
                fullName: sql`excluded.full_name`,
                company: sql`excluded.company`,
                // Keep the known role when this submission has none (walkthroughs always have one).
                role: sql`coalesce(nullif(excluded.role, ''), ${contacts.role})`,
                phone: sql`coalesce(excluded.phone, ${contacts.phone})`,
                lastSeenAt: sql`greatest(${contacts.lastSeenAt}, excluded.last_seen_at)`,
                enquiryCount: sql`${contacts.enquiryCount} + 1`,
              },
        })
        // xmax = 0 only for a freshly inserted row.
        .returning({ id: contacts.id, inserted: sql<boolean>`(xmax = 0)`, enquiryCount: contacts.enquiryCount });
      if (!contact) throw new Error("Contact upsert returned nothing");
      // A repeat contact already had a real (non-spam) enquiry before this one.
      const repeatContact = isNoise ? !contact.inserted : contact.enquiryCount > 1;

      const a = p.attribution;
      const inserted = await tx
        .insert(enquiries)
        .values({
          submissionId: p.submission_id,
          siteId: site.id,
          siteLabel: p.site,
          contactId: contact.id,
          form: p.form,
          submittedAt: p.submitted_at,
          receivedAt: now,
          fullName: f.full_name,
          workEmail: f.work_email.trim(),
          company: f.company,
          ...formFields,
          phone: f.phone,
          utmSource: a.utm_source ?? null,
          utmMedium: a.utm_medium ?? null,
          utmCampaign: a.utm_campaign ?? null,
          utmContent: a.utm_content ?? null,
          utmTerm: a.utm_term ?? null,
          liFatId: a.li_fat_id ?? null,
          gclid: a.gclid ?? null,
          fbclid: a.fbclid ?? null,
          msclkid: a.msclkid ?? null,
          referrer: a.referrer ?? null,
          landingUrl: a.landing_url ?? null,
          consentAnalytics: p.consent.analytics,
          consentMarketing: p.consent.marketing,
          isSpam,
          isTest,
          origin: meta.origin?.slice(0, 300) ?? null,
          repeatContact,
          ipHash: meta.ip,
          userAgent: meta.userAgent?.slice(0, 500) ?? null,
        })
        .onConflictDoNothing({ target: enquiries.submissionId })
        .returning({ id: enquiries.id });
      // A concurrent request stored this submission first: undo the contact change and replay.
      if (inserted.length === 0) throw new ReplayDetected();

      return { submission_id: p.submission_id, contact_id: contact.id, duplicate: repeatContact, test: isTest };
    });
    return { result, created: true };
  } catch (err) {
    if (!(err instanceof ReplayDetected) && !isUniqueViolation(err)) throw err;
    const replay = await findBySubmission(db, p.submission_id);
    if (!replay) throw err;
    return { result: replay, created: false };
  }
}

async function findBySubmission(db: Db, submissionId: string): Promise<IngestResponse | null> {
  const [row] = await db
    .select({ contactId: enquiries.contactId, repeatContact: enquiries.repeatContact, isTest: enquiries.isTest })
    .from(enquiries)
    .where(eq(enquiries.submissionId, submissionId))
    .limit(1);
  return row ? { submission_id: submissionId, contact_id: row.contactId, duplicate: row.repeatContact, test: row.isTest } : null;
}

function isUniqueViolation(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } };
  return e?.code === "23505" || e?.cause?.code === "23505";
}
