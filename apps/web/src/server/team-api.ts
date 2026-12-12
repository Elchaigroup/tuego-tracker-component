import { and, asc, eq, gte, isNotNull, isNull, type SQL } from "drizzle-orm";
import { LABELS, WORKFLOWS, formatRequest, isGpuRequest, type Workflow } from "@tuego/core";
import { getDb, type Db } from "@/db/client";
import { apiKeys, auditLog, enquiries, replyTemplates } from "@/db/schema";
import { brands, type Brand } from "@/lib/brands";
import { refreshCompanies } from "./companies";
import { randomToken, sha256 } from "@/lib/crypto";
import { checkRateLimit } from "./rate-limit";
import { withSignature, type ReplySignature } from "@/lib/reply-signature";
import { getSignature } from "./reply-signature";

// The team API (/api/v1): the mail team's system reads new enquiries, with the reply to send filled in from the
// templates in Settings → Replies, and reports back once it has emailed the client. Contract: docs/team-api.md.

export const REPLY_TOPICS = [...WORKFLOWS, "default"] as const;
export type ReplyTopic = (typeof REPLY_TOPICS)[number];
export const PLACEHOLDERS = ["first_name", "full_name", "company", "role", "topic", "city", "request", "brand"] as const;

/** Topic of a GPU capacity request (Center AI Vision), which has no workflow. Its reply is the fallback one. */
const GPU_CAPACITY_TOPIC = "gpu_capacity";
const GPU_CAPACITY_LABEL = "GPU capacity request";

type Enquiry = typeof enquiries.$inferSelect;
type Template = typeof replyTemplates.$inferSelect;
type ApiKey = typeof apiKeys.$inferSelect;

// ---------- Keys ----------

const KEY_PREFIX = "tt_";

/** A new key: the caller shows `key` once; only its hash is stored. */
export async function createApiKey(db: Db, name: string, createdBy: string) {
  const key = `${KEY_PREFIX}${randomToken(32)}`;
  const [row] = await db
    .insert(apiKeys)
    .values({ name, keyHash: sha256(key), keyPrefix: key.slice(0, 10), createdBy })
    .returning({ id: apiKeys.id });
  await db.insert(auditLog).values({ actor: createdBy, entity: "api_key", entityId: row!.id, field: "created", toValue: name });
  return { id: row!.id, key };
}

export async function revokeApiKey(db: Db, id: string, actor: string) {
  await db.update(apiKeys).set({ revokedAt: new Date().toISOString() }).where(and(eq(apiKeys.id, id), isNull(apiKeys.revokedAt)));
  await db.insert(auditLog).values({ actor, entity: "api_key", entityId: id, field: "revoked", toValue: true });
}

export interface ApiCaller {
  db: Db;
  brand: Brand;
  key: ApiKey;
}

/** Finds the brand and key behind `Authorization: Bearer tt_…`. Null when missing, unknown or revoked. */
export async function authenticate(req: Request): Promise<ApiCaller | null> {
  const header = req.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  if (!match || !match[1]!.startsWith(KEY_PREFIX)) return null;
  const hash = sha256(match[1]!);
  await refreshCompanies();
  for (const brand of brands()) {
    const db = getDb(brand.id);
    const [key] = await db.select().from(apiKeys).where(eq(apiKeys.keyHash, hash)).limit(1);
    if (!key) continue;
    if (key.revokedAt) return null;
    // Record use at most once a minute.
    const now = Date.now();
    if (!key.lastUsedAt || now - Date.parse(key.lastUsedAt) > 60_000) {
      await db.update(apiKeys).set({ lastUsedAt: new Date(now).toISOString() }).where(eq(apiKeys.id, key.id));
    }
    return { db, brand, key };
  }
  return null;
}

export function apiJson(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

/** Authenticates and rate-limits (120 requests a minute per key). Returns the caller or the error response. */
export async function guard(req: Request): Promise<ApiCaller | Response> {
  const caller = await authenticate(req);
  if (!caller) return apiJson({ error: "unauthorized", message: "Send Authorization: Bearer <your API key>." }, 401, { "WWW-Authenticate": "Bearer" });
  const limit = await checkRateLimit(caller.db, `api:${caller.key.id}`, [{ windowSeconds: 60, limit: 120 }]);
  if (!limit.allowed) return apiJson({ error: "rate_limited" }, 429, { "Retry-After": String(limit.retryAfterSeconds) });
  return caller;
}

// ---------- Reply templates ----------

export async function listTemplates(db: Db): Promise<Template[]> {
  return db.select().from(replyTemplates);
}

export async function saveTemplate(db: Db, topic: ReplyTopic, subject: string, body: string, actor: string) {
  const now = new Date().toISOString();
  if (!subject.trim() && !body.trim()) {
    await db.delete(replyTemplates).where(eq(replyTemplates.topic, topic));
  } else {
    const row = { topic, subject: subject.trim(), body: body.replace(/\r\n/g, "\n").trim(), updatedBy: actor, updatedAt: now };
    await db.insert(replyTemplates).values(row).onConflictDoUpdate({ target: replyTemplates.topic, set: row });
  }
  await db.insert(auditLog).values({ actor, entity: "reply_template", entityId: topic, field: "saved", toValue: subject.trim() || null });
}

/** Fills {placeholders}. Unknown ones are left as typed so a mistake is visible, not silently blank. */
export function fillTemplate(text: string, vars: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in vars ? vars[name]! : whole));
}

export function templateVars(
  e: Pick<Enquiry, "fullName" | "company" | "role" | "workflow" | "city"> & Partial<Pick<Enquiry, "details">>,
  brand: Pick<Brand, "name">,
): Record<string, string> {
  const full = e.fullName.trim();
  return {
    first_name: full.split(/\s+/)[0] ?? full,
    full_name: full,
    company: e.company,
    role: e.role ?? "",
    topic: e.workflow ? (LABELS.workflow[e.workflow as Workflow] ?? e.workflow) : e.details ? (isGpuRequest(e.details) ? GPU_CAPACITY_LABEL : LABELS.form[e.details.kind]) : "",
    city: e.city ? (LABELS.city[e.city as keyof typeof LABELS.city] ?? e.city) : "",
    request: e.details ? formatRequest(e.details) : "",
    brand: brand.name,
  };
}

/** The enquiry's topic: the walkthrough's workflow, or "gpu_capacity" for a GPU capacity request. */
export function enquiryTopic(e: Pick<Enquiry, "workflow" | "form">): string {
  return e.workflow ?? (e.form === "gpu_capacity" ? GPU_CAPACITY_TOPIC : "default");
}

/** The topic's template, else the default one, else null. */
export function pickTemplate(templates: Template[], topic: string): Template | null {
  return templates.find((t) => t.topic === topic) ?? templates.find((t) => t.topic === "default") ?? null;
}

// ---------- Enquiries ----------

/** Postgres text time ("2026-11-28 11:12:00.04+04") to ISO 8601 UTC ("2026-11-28T07:12:00.040Z"). */
export function isoUtc(v: string | null): string | null {
  if (!v) return null;
  const d = new Date(v.replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00"));
  return Number.isNaN(d.getTime()) ? v : d.toISOString();
}

/** One enquiry as the team API returns it. */
export function toApiEnquiry(e: Enquiry, templates: Template[], brand: Brand, signature: ReplySignature | null = null) {
  const vars = templateVars(e, brand);
  const topic = enquiryTopic(e);
  const tpl = pickTemplate(templates, topic);
  return {
    id: e.id,
    brand: brand.id,
    received_at: isoUtc(e.receivedAt),
    client: {
      full_name: vars.full_name,
      first_name: vars.first_name,
      email: e.workEmail,
      company: e.company,
      role: e.role,
      phone: e.phone,
      city: vars.city || null,
      company_size: e.companySize,
    },
    enquiry: {
      topic,
      topic_label: vars.topic,
      message: e.improve ?? (e.details && isGpuRequest(e.details) ? e.details.notes : null),
      /** The request in one line (GPU capacity, NFC dealer application or buyer request); null for walkthroughs. */
      request: vars.request || null,
      details: e.details ?? null,
      form: e.form,
      page: e.landingUrl,
      utm_campaign: e.utmCampaign,
    },
    consent_marketing: e.consentMarketing,
    qualification: e.status,
    reply: tpl
      ? { to: e.workEmail, subject: fillTemplate(tpl.subject, vars), ...withSignature(fillTemplate(tpl.body, vars), signature), template: tpl.topic }
      : null,
    replied_at: isoUtc(e.repliedAt),
    replied_by: e.repliedBy,
  };
}

/** Real enquiries only: no spam, QA tests or sample rows. */
const real = () => and(eq(enquiries.isSpam, false), eq(enquiries.isTest, false), eq(enquiries.isSample, false));

export async function listForApi(caller: ApiCaller, opts: { status: "unreplied" | "replied" | "all"; since?: string; limit: number }) {
  const where: SQL[] = [real()!];
  if (opts.status === "unreplied") where.push(isNull(enquiries.repliedAt));
  if (opts.status === "replied") where.push(isNotNull(enquiries.repliedAt));
  if (opts.since) where.push(gte(enquiries.receivedAt, opts.since));
  const [rows, templates, signature] = await Promise.all([
    caller.db.select().from(enquiries).where(and(...where)).orderBy(asc(enquiries.receivedAt), asc(enquiries.id)).limit(opts.limit + 1),
    listTemplates(caller.db),
    getSignature(caller.db),
  ]);
  const page = rows.slice(0, opts.limit);
  return {
    data: page.map((e) => toApiEnquiry(e, templates, caller.brand, signature)),
    has_more: rows.length > opts.limit,
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function findForApi(caller: ApiCaller, id: string) {
  if (!UUID.test(id)) return null;
  const [row] = await caller.db.select().from(enquiries).where(and(eq(enquiries.id, id), real())).limit(1);
  return row ?? null;
}

/** Records that the client was emailed. Idempotent: a second call keeps the first time. */
export async function markReplied(caller: ApiCaller, e: Enquiry, input: { by?: string; sentAt?: string }) {
  if (e.repliedAt) return e;
  const repliedAt = input.sentAt ?? new Date().toISOString();
  const repliedBy = input.by?.trim() || caller.key.name;
  const [row] = await caller.db.update(enquiries).set({ repliedAt, repliedBy }).where(eq(enquiries.id, e.id)).returning();
  await caller.db.insert(auditLog).values({ actor: `api:${caller.key.name}`, entity: "enquiry", entityId: e.id, field: "replied_at", toValue: repliedAt });
  return row!;
}
