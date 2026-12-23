import { and, asc, desc, eq, gte, isNull, lt, notExists, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import {
  CITIES,
  COMPANY_SIZES,
  DECISION_ROLES,
  FOLLOW_UP_STATES,
  QUALIFICATION_STATUSES,
  WORKFLOWS,
  WORKFLOW_FITS,
  type AuditEntry,
  type Enquiry,
  type EnquiryForm,
} from "@tuego/core";
import type { EnquiryFilterValues, EnquiryListItem } from "@tuego/ui";
import type { Db } from "@/db/client";
import { auditLog, contacts, enquiries, reviewers } from "@/db/schema";
import { loadCampaignIndex, resolveCampaign } from "./campaigns";
import { dubaiDayEnd, dubaiDayStart } from "./report-calendar";

type Row = typeof enquiries.$inferSelect;
const TEST_AUDIT_FIELD = "isTest";

const oneOf = <T extends readonly string[]>(list: T, v: string | undefined): T[number] | undefined =>
  v && (list as readonly string[]).includes(v) ? (v as T[number]) : undefined;
const isDate = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

export function filterConditions(f: EnquiryFilterValues): SQL[] {
  const where: SQL[] = [];
  const from = isDate(f.from);
  const to = isDate(f.to);
  if (from) where.push(gte(enquiries.submittedAt, dubaiDayStart(from)));
  if (to) where.push(lt(enquiries.submittedAt, dubaiDayEnd(to)));
  if (f.campaign === "__none") where.push(isNull(enquiries.utmCampaign));
  else if (f.campaign) where.push(sql`lower(${enquiries.utmCampaign}) = lower(${f.campaign})`);
  if (f.form) where.push(eq(enquiries.form, f.form));
  const status = oneOf(QUALIFICATION_STATUSES, f.status);
  if (status) where.push(eq(enquiries.status, status));
  const city = oneOf(CITIES, f.city);
  if (city) where.push(eq(enquiries.city, city));
  const size = oneOf(COMPANY_SIZES, f.size);
  if (size) where.push(eq(enquiries.companySize, size));
  const workflow = oneOf(WORKFLOWS, f.workflow);
  if (workflow) where.push(eq(enquiries.workflow, workflow));
  const followUp = oneOf(FOLLOW_UP_STATES, f.followUp);
  if (followUp) where.push(eq(enquiries.followUp, followUp));
  const q = f.q?.trim().slice(0, 100);
  if (q) {
    const like = `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
    where.push(sql`(${enquiries.fullName} ilike ${like} or ${enquiries.company} ilike ${like} or ${enquiries.workEmail} ilike ${like})`);
  }
  if (f.test === "only") where.push(eq(enquiries.isTest, true));
  else if (f.test !== "include") where.push(eq(enquiries.isTest, false));
  if (f.spam === "only") where.push(eq(enquiries.isSpam, true));
  else if (f.spam !== "include") where.push(eq(enquiries.isSpam, false));
  return where;
}

/** How many enquiries match the filters (for the page numbers). */
export async function countEnquiries(db: Db, f: EnquiryFilterValues): Promise<number> {
  const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(enquiries).where(and(...filterConditions(f)));
  return row?.n ?? 0;
}

export async function listEnquiries(db: Db, f: EnquiryFilterValues, limit = 500, offset = 0): Promise<EnquiryListItem[]> {
  const rows = await db
    .select({ e: enquiries, contactEnquiryCount: contacts.enquiryCount })
    .from(enquiries)
    .innerJoin(contacts, eq(contacts.id, enquiries.contactId))
    .where(and(...filterConditions(f)))
    .orderBy(desc(enquiries.submittedAt), desc(enquiries.id))
    .limit(limit)
    .offset(offset);
  const index = await loadCampaignIndex(db);
  return rows.map(({ e, contactEnquiryCount }) => ({
    campaign: resolveCampaign(index, e),
    id: e.id,
    submittedAt: e.submittedAt,
    fullName: e.fullName,
    company: e.company,
    role: e.role,
    city: e.city,
    companySize: e.companySize,
    workflow: e.workflow,
    details: e.details,
    utmCampaign: e.utmCampaign,
    utmContent: e.utmContent,
    status: e.status,
    reviewer: e.reviewer,
    isSpam: e.isSpam,
    repeatContact: e.repeatContact,
    contactEnquiryCount,
    sample: e.isSample,
    test: e.isTest,
    followUp: e.followUp,
  }));
}

export async function listCampaignValues(db: Db): Promise<string[]> {
  const rows = await db
    .selectDistinct({ c: enquiries.utmCampaign })
    .from(enquiries)
    .where(sql`${enquiries.utmCampaign} is not null`)
    .orderBy(asc(enquiries.utmCampaign));
  return rows.map((r) => r.c!).filter(Boolean);
}

export function toEnquiry(e: Row): Enquiry {
  return {
    id: e.id,
    submissionId: e.submissionId,
    contactId: e.contactId,
    submittedAt: e.submittedAt,
    receivedAt: e.receivedAt,
    site: e.siteLabel,
    form: e.form,
    fullName: e.fullName,
    workEmail: e.workEmail,
    company: e.company,
    role: e.role,
    city: e.city,
    companySize: e.companySize,
    workflow: e.workflow,
    details: e.details,
    improve: e.improve,
    phone: e.phone,
    attribution: {
      utm_source: e.utmSource,
      utm_medium: e.utmMedium,
      utm_campaign: e.utmCampaign,
      utm_content: e.utmContent,
      utm_term: e.utmTerm,
      li_fat_id: e.liFatId,
      gclid: e.gclid,
      fbclid: e.fbclid,
      msclkid: e.msclkid,
      referrer: e.referrer,
      landing_url: e.landingUrl,
    },
    consentAnalytics: e.consentAnalytics,
    consentMarketing: e.consentMarketing,
    isSpam: e.isSpam,
    repeatContact: e.repeatContact,
    sample: e.isSample,
    test: e.isTest,
    origin: e.origin,
    followUp: {
      state: e.followUp,
      note: e.followUpNote,
      contactedAt: e.contactedAt,
      contactedBy: e.contactedBy,
      completedAt: e.completedAt,
      completedBy: e.completedBy,
    },
    review: {
      reviewer: e.reviewer,
      status: e.status,
      reason: e.reason,
      salesConversationHeld: e.salesConversationHeld,
      walkthroughHeld: e.walkthroughHeld,
      agreedNextStep: e.agreedNextStep,
      decisionRole: e.decisionRole,
      workflowFit: e.workflowFit,
      checklist: e.checklistAnswers ? e.checklistAnswers.split(",") : undefined,
      reviewedAt: e.reviewedAt,
    },
  };
}

export async function getEnquiry(db: Db, id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const [row] = await db.select().from(enquiries).where(eq(enquiries.id, id)).limit(1);
  if (!row) return null;
  const [siblings, audit] = await Promise.all([
    db
      .select()
      .from(enquiries)
      .where(and(eq(enquiries.contactId, row.contactId), sql`${enquiries.id} <> ${row.id}`))
      .orderBy(desc(enquiries.submittedAt)),
    listAudit(db, "enquiry", row.id),
  ]);
  const campaign = resolveCampaign(await loadCampaignIndex(db), row);
  const canRestoreTest = row.isTest && audit.some((entry) => entry.field === TEST_AUDIT_FIELD && entry.to === true);
  return { enquiry: toEnquiry(row), siblings: siblings.map(toEnquiry), audit, campaign, canRestoreTest };
}

export async function listAudit(db: Db, entity: string, entityId: string): Promise<AuditEntry[]> {
  const rows = await db
    .select()
    .from(auditLog)
    .where(and(eq(auditLog.entity, entity), eq(auditLog.entityId, entityId)))
    .orderBy(desc(auditLog.at));
  return rows.map((r) => ({ id: r.id, at: r.at, actor: r.actor, entity: r.entity, entityId: r.entityId, field: r.field, from: r.fromValue, to: r.toValue }));
}

// ---------- Review ----------

function manualTestAuditCondition(enquiryId: string | SQL) {
  return and(eq(auditLog.entity, "enquiry"), eq(auditLog.entityId, enquiryId), eq(auditLog.field, TEST_AUDIT_FIELD), eq(auditLog.toValue, true));
}

export function listAutomaticTestEnquiries(db: Db) {
  const manualMarks = db.select({ id: auditLog.id }).from(auditLog).where(manualTestAuditCondition(sql`${enquiries.id}::text`));
  return db
    .select({ id: enquiries.id, contactId: enquiries.contactId, origin: enquiries.origin })
    .from(enquiries)
    .where(and(eq(enquiries.isTest, true), notExists(manualMarks)));
}

const testStatusInputSchema = z.object({
  enquiryId: z.uuid(),
  isTest: z.enum(["true", "false"]).transform((value) => value === "true"),
});

export function testStatusInputFromForm(fd: FormData) {
  return testStatusInputSchema.safeParse({ enquiryId: fd.get("enquiryId"), isTest: fd.get("isTest") });
}

/** Change reporting eligibility without changing the enquiry's qualification or ingest receipt. */
export async function setEnquiryTestStatus(db: Db, { enquiryId, isTest }: z.infer<typeof testStatusInputSchema>, actor: string) {
  return db.transaction(async (tx) => {
    const [entry] = await tx.select({ contactId: enquiries.contactId }).from(enquiries).where(eq(enquiries.id, enquiryId));
    if (!entry) return "missing";

    // Ingest also locks the contact before writing an enquiry. Serialize the recount with ingest and with
    // reclassification of other enquiries from this contact.
    await tx.select({ id: contacts.id }).from(contacts).where(eq(contacts.id, entry.contactId)).for("update");
    const [current] = await tx.select({ isTest: enquiries.isTest }).from(enquiries).where(eq(enquiries.id, enquiryId)).for("update");
    if (!current) return "missing";
    if (current.isTest === isTest) return "unchanged";

    if (!isTest) {
      const [manualMark] = await tx.select({ id: auditLog.id }).from(auditLog).where(manualTestAuditCondition(enquiryId)).limit(1);
      if (!manualMark) return "automatic_test";
    }

    const now = new Date().toISOString();
    await tx.update(enquiries).set({ isTest, updatedAt: now }).where(eq(enquiries.id, enquiryId));
    const enquiryCount = await tx.$count(enquiries, and(eq(enquiries.contactId, entry.contactId), eq(enquiries.isSpam, false), eq(enquiries.isTest, false)));
    await tx.update(contacts).set({ enquiryCount }).where(eq(contacts.id, entry.contactId));
    await tx.insert(auditLog).values({ at: now, actor, entity: "enquiry", entityId: enquiryId, field: TEST_AUDIT_FIELD, fromValue: current.isTest, toValue: isTest });
    return isTest ? "test_marked" : "test_restored";
  });
}

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v));

// ---------- Follow-up ----------

const followUpInputSchema = z.object({
  enquiryId: z.uuid(),
  state: z.enum(FOLLOW_UP_STATES),
  note: text(2000),
});
export type FollowUpInput = z.infer<typeof followUpInputSchema>;

export function followUpInputFromForm(fd: FormData) {
  return followUpInputSchema.safeParse({ enquiryId: fd.get("enquiryId"), state: fd.get("followUpState"), note: fd.get("followUpNote") ?? "" });
}

/**
 * Records where the team is with the lead. Contacted is stamped the first time (and kept when it moves on to completed);
 * completed is stamped when it is completed; back to "not contacted" clears both. One audit entry per changed field.
 * Returns the changed fields.
 */
export async function setFollowUp(db: Db, input: FollowUpInput, actor: string): Promise<string[]> {
  return db.transaction(async (tx) => {
    const [cur] = await tx.select().from(enquiries).where(eq(enquiries.id, input.enquiryId)).for("update").limit(1);
    if (!cur) throw new Error("Enquiry not found");
    const now = new Date().toISOString();
    const open = input.state === "open";
    const next = {
      followUp: input.state,
      followUpNote: input.note,
      contactedAt: open ? null : (cur.contactedAt ?? now),
      contactedBy: open ? null : (cur.contactedBy ?? actor),
      completedAt: input.state === "completed" ? (cur.followUp === "completed" ? cur.completedAt : now) : null,
      completedBy: input.state === "completed" ? (cur.followUp === "completed" ? cur.completedBy : actor) : null,
    };
    const changed: string[] = [];
    if (cur.followUp !== next.followUp) changed.push("followUp");
    if ((cur.followUpNote ?? null) !== next.followUpNote) changed.push("followUpNote");
    if (changed.length === 0) return [];
    await tx.update(enquiries).set({ ...next, updatedAt: now }).where(eq(enquiries.id, cur.id));
    await tx.insert(auditLog).values(
      changed.map((field) => ({
        at: now,
        actor,
        entity: "enquiry",
        entityId: cur.id,
        field,
        fromValue: field === "followUp" ? cur.followUp : cur.followUpNote,
        toValue: field === "followUp" ? next.followUp : next.followUpNote,
      })),
    );
    return changed;
  });
}

export const reviewInputSchema = z.object({
  enquiryId: z.uuid(),
  reviewer: text(320),
  status: z.enum(QUALIFICATION_STATUSES),
  reason: text(2000),
  salesConversationHeld: z.boolean(),
  walkthroughHeld: z.boolean().optional(),
  agreedNextStep: text(2000),
  decisionRole: z.enum(DECISION_ROLES),
  workflowFit: z.enum(WORKFLOW_FITS),
  /** "yes", "no" or "" per point of an answered checklist, comma-separated; absent when the form has none. */
  checklistAnswers: z
    .string()
    .regex(/^(yes|no)?(,(yes|no)?){0,19}$/)
    .nullable()
    .optional(),
});
export type ReviewInput = z.infer<typeof reviewInputSchema>;

export function reviewInputFromForm(fd: FormData) {
  return reviewInputSchema.safeParse({
    enquiryId: fd.get("enquiryId"),
    reviewer: fd.get("reviewer") ?? "",
    status: fd.get("status"),
    reason: fd.get("reason") ?? "",
    salesConversationHeld: fd.get("salesConversationHeld") === "on",
    walkthroughHeld: fd.has("recordWalkthroughOutcome") ? fd.get("walkthroughHeld") === "on" : undefined,
    agreedNextStep: fd.get("agreedNextStep") ?? "",
    decisionRole: fd.get("decisionRole") ?? "unknown",
    workflowFit: fd.get("workflowFit") ?? "unknown",
    checklistAnswers: checklistFromForm(fd),
  });
}

/**
 * The answers of a form with an answered checklist (`checklistCount` points, `checklist_0`…), or undefined without one.
 * Null when no point is answered, as an unanswered record is stored, so saving it untouched changes nothing.
 */
function checklistFromForm(fd: FormData): string | null | undefined {
  const count = Number(fd.get("checklistCount"));
  if (!Number.isInteger(count) || count < 1 || count > 20) return undefined;
  const answers = Array.from({ length: count }, (_, i) => {
    const v = fd.get(`checklist_${i}`);
    return v === "yes" || v === "no" ? v : "";
  });
  return answers.some(Boolean) ? answers.join(",") : null;
}

/** A qualification decision either way, which an answered checklist must back. */
const DECISIONS: readonly string[] = ["qualified", "not_qualified"];

/** Thrown when a decision is saved without every point of the brand's checklist answered. Nothing is saved. */
export class ChecklistIncompleteError extends Error {
  constructor() {
    super("Answer every point of the checklist before qualifying or not qualifying.");
  }
}

/** Whether `answers` gives "yes" or "no" to each of the `points`. */
export function checklistComplete(answers: string | null | undefined, points: number): boolean {
  if (!answers) return false;
  const each = answers.split(",");
  return each.length === points && each.every((a) => a === "yes" || a === "no");
}

const REVIEW_FIELDS = ["reviewer", "status", "reason", "salesConversationHeld", "walkthroughHeld", "agreedNextStep", "decisionRole", "workflowFit", "checklistAnswers"] as const;

/** A brand's answered checklist: how many points it has, and the forms whose enquiries must answer it. */
export interface AnsweredChecklist {
  points: number;
  forms: readonly EnquiryForm[];
}

/**
 * Save the review fields and write one audit entry per changed field. Returns the changed field names.
 * With `checklist` (NFC's, for dealer applications), a qualified or not-qualified decision on an enquiry of one of its
 * forms needs a "yes" or "no" to every point, or `ChecklistIncompleteError` is thrown and nothing is saved. The form
 * is read from the stored enquiry, never from the request.
 */
export async function saveReview(db: Db, input: ReviewInput, actor: string, people: Db = db, checklist?: AnsweredChecklist): Promise<string[]> {
  if (input.reviewer) {
    // `people` holds the reviewer list, which every brand shares.
    const [rv] = await people.select().from(reviewers).where(eq(reviewers.email, input.reviewer.toLowerCase())).limit(1);
    if (!rv) throw new Error("The reviewer must be on the reviewer list.");
  }
  return db.transaction(async (tx) => {
    const [current] = await tx.select().from(enquiries).where(eq(enquiries.id, input.enquiryId)).for("update").limit(1);
    if (!current) throw new Error("Enquiry not found");
    if (checklist && checklist.forms.includes(current.form) && DECISIONS.includes(input.status) && !checklistComplete(input.checklistAnswers, checklist.points)) {
      throw new ChecklistIncompleteError();
    }
    const changed = REVIEW_FIELDS.filter((k) => input[k] !== undefined && current[k] !== input[k]);
    if (changed.length === 0) return [];
    const now = new Date().toISOString();
    await tx
      .update(enquiries)
      .set({ ...Object.fromEntries(changed.map((k) => [k, input[k]])), reviewedAt: now, updatedAt: now })
      .where(eq(enquiries.id, input.enquiryId));
    await tx.insert(auditLog).values(
      changed.map((k) => ({ at: now, actor, entity: "enquiry", entityId: input.enquiryId, field: k, fromValue: current[k], toValue: input[k] })),
    );
    return changed;
  });
}

/** Recent enquiries for the dashboard lead list, with counts per tab. Spam excluded. */
export async function listRecentLeads(db: Db, range: { from: string; to: string }, tab: "review" | "qualified" | "all", limit = 12) {
  const base = [
    eq(enquiries.isSpam, false),
    eq(enquiries.isTest, false),
    gte(enquiries.submittedAt, dubaiDayStart(range.from)),
    lt(enquiries.submittedAt, dubaiDayEnd(range.to)),
  ];
  const tabFilter = tab === "review" ? eq(enquiries.status, "new") : tab === "qualified" ? eq(enquiries.status, "qualified") : undefined;
  const [rows, counts] = await Promise.all([
    db
      .select()
      .from(enquiries)
      .where(and(...base, ...(tabFilter ? [tabFilter] : [])))
      .orderBy(desc(enquiries.submittedAt))
      .limit(limit),
    db
      .select({ status: enquiries.status, n: sql<number>`count(*)::int` })
      .from(enquiries)
      .where(and(...base))
      .groupBy(enquiries.status),
  ]);
  const count = (s?: string) => counts.filter((c) => !s || c.status === s).reduce((a, c) => a + c.n, 0);
  const index = await loadCampaignIndex(db);
  return {
    leads: rows.map((e) => ({
      campaign: resolveCampaign(index, e),
      id: e.id,
      submittedAt: e.submittedAt,
      fullName: e.fullName,
      company: e.company,
      role: e.role,
      workEmail: e.workEmail,
      city: e.city,
      companySize: e.companySize,
      workflow: e.workflow,
      details: e.details,
      improve: e.improve,
      utmSource: e.utmSource,
      utmCampaign: e.utmCampaign,
      utmContent: e.utmContent,
      status: e.status,
      reviewer: e.reviewer,
      reason: e.reason,
      agreedNextStep: e.agreedNextStep,
      repeatContact: e.repeatContact,
      sample: e.isSample,
    })),
    counts: { review: count("new"), qualified: count("qualified"), all: count() },
  };
}
