import { and, desc, eq, ilike, lt, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import { hrApplicants, hrCvs, hrEvents, hrJobs } from "@/db/hr-schema";
import { cleanTag, KEEP_MONTHS, MAX_CV_BYTES, payNotice, sourceOf, SOURCES, APPLICANT_STATUSES, type ApplicantStatus, type Source } from "@/lib/hr";
import { getJobBySlug, isUuid } from "./jobs";

export type Applicant = typeof hrApplicants.$inferSelect;

const opt = (max = 120) => z.string().trim().max(max).default("");
const applySchema = z.object({
  submissionId: z.uuid(),
  fullName: z.string().trim().min(2).max(120),
  email: z.email().max(200).transform((e) => e.toLowerCase()),
  phone: z.string().trim().min(6).max(40).regex(/^[+\d][\d\s().-]+$/),
  city: opt(), experience: opt(), visaStatus: opt(), noticePeriod: opt(), expectedSalary: opt(), heardFrom: opt(),
  consent: z.literal("yes"),
});

/** The file's real type, from its first bytes: the name and type a browser sends can be anything. */
export function cvType(bytes: Uint8Array): { mime: string; ext: string } | null {
  const starts = (...b: number[]) => b.every((x, i) => bytes[i] === x);
  if (starts(0x25, 0x50, 0x44, 0x46)) return { mime: "application/pdf", ext: "pdf" };
  if (starts(0x50, 0x4b, 0x03, 0x04)) return { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ext: "docx" };
  if (starts(0xd0, 0xcf, 0x11, 0xe0)) return { mime: "application/msword", ext: "doc" };
  return null;
}

export type ApplyResult = { ok: true } | { ok: false; status: number; error: string };

/** Saves one application from the careers site. Sending the same submission twice stores it once. */
export async function saveApplication(db: Db, fd: FormData, ownHosts: string[] = []): Promise<ApplyResult> {
  const s = (k: string) => {
    const v = fd.get(k);
    return typeof v === "string" ? v : "";
  };
  if (s("website")) return { ok: true }; // honeypot: only bots fill it in
  const p = applySchema.safeParse(Object.fromEntries(["submissionId", "fullName", "email", "phone", "city", "experience", "visaStatus", "noticePeriod", "expectedSalary", "heardFrom", "consent"].map((k) => [k, s(k)])));
  if (!p.success) {
    const field = String(p.error.issues[0]?.path[0] ?? "");
    const msg: Record<string, string> = { fullName: "Please enter your full name.", email: "Please enter a valid email address.", phone: "Please enter a valid phone number.", consent: "Please tick the privacy box." };
    return { ok: false, status: 400, error: msg[field] ?? "Please check the form and try again." };
  }
  const job = await getJobBySlug(db, s("job"));
  if (!job || job.status !== "open") return { ok: false, status: 404, error: "This job is no longer open." };

  // The page they filled in may be older than a change to the job's pay, so they must have accepted today's terms.
  const notice = payNotice(job.payType, job.salary);
  if (notice && s("payAccepted") !== notice.accept) return { ok: false, status: 400, error: `${notice.title}. Please tick the box to accept this. If you can't see it, reload the page.` };

  const file = fd.get("cv");
  if (!(file instanceof File) || file.size === 0) return { ok: false, status: 400, error: "Please attach your CV." };
  if (file.size > MAX_CV_BYTES) return { ok: false, status: 400, error: "Your CV is too large. The limit is 8 MB." };
  const data = Buffer.from(await file.arrayBuffer());
  const type = cvType(data);
  if (!type) return { ok: false, status: 400, error: "Your CV must be a PDF or Word file." };

  const answers = job.questions.map((q, i) => ({ q, a: s(`q${i}`).trim().slice(0, 2000) }));
  const utm = { utmSource: cleanTag(s("utm_source")), utmMedium: cleanTag(s("utm_medium")), utmCampaign: cleanTag(s("utm_campaign")), utmContent: cleanTag(s("utm_content")), referrer: s("referrer").slice(0, 500) };
  const { consent: _consent, ...fields } = p.data;
  const base = file.name.replace(/\.[^.]*$/, "").replace(/[^\p{L}\p{N} ._-]/gu, "_").slice(0, 80) || "CV";
  await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(hrApplicants)
      .values({ ...fields, ...(notice ? { expectedSalary: "" } : {}), payType: job.payType, payAcceptedAt: notice ? new Date().toISOString() : null, jobId: job.id, answers, ...utm, source: sourceOf(utm, ownHosts), consentAt: new Date().toISOString() })
      .onConflictDoNothing({ target: hrApplicants.submissionId })
      .returning({ id: hrApplicants.id });
    if (row) await tx.insert(hrCvs).values({ applicantId: row.id, fileName: `${base}.${type.ext}`, mime: type.mime, size: data.length, data });
  });
  return { ok: true };
}

export interface ApplicantFilter {
  q?: string;
  job?: string;
  status?: string;
  source?: string;
}
export const PAGE_SIZE = 50;

export async function listApplicants(db: Db, f: ApplicantFilter = {}, page = 1, size = PAGE_SIZE) {
  const like = f.q ? `%${f.q.slice(0, 100).replace(/[\\%_]/g, "\\$&")}%` : null;
  const where = and(
    like ? or(ilike(hrApplicants.fullName, like), ilike(hrApplicants.email, like), ilike(hrApplicants.phone, like), ilike(hrApplicants.city, like)) : undefined,
    f.job && isUuid(f.job) ? eq(hrApplicants.jobId, f.job) : undefined,
    (APPLICANT_STATUSES as readonly string[]).includes(f.status ?? "") ? eq(hrApplicants.status, f.status as ApplicantStatus) : undefined,
    (SOURCES as readonly string[]).includes(f.source ?? "") ? eq(hrApplicants.source, f.source as Source) : undefined,
  );
  const [rows, [total]] = await Promise.all([
    db.select({ a: hrApplicants, jobTitle: hrJobs.title }).from(hrApplicants).innerJoin(hrJobs, eq(hrJobs.id, hrApplicants.jobId)).where(where).orderBy(desc(hrApplicants.createdAt)).limit(size).offset((page - 1) * size),
    db.select({ n: sql<number>`count(*)::int` }).from(hrApplicants).where(where),
  ]);
  return { rows: rows.map((r) => ({ ...r.a, jobTitle: r.jobTitle })), total: total?.n ?? 0 };
}

export async function getApplicant(db: Db, id: string) {
  if (!isUuid(id)) return null;
  const [r] = await db.select({ a: hrApplicants, job: hrJobs }).from(hrApplicants).innerJoin(hrJobs, eq(hrJobs.id, hrApplicants.jobId)).where(eq(hrApplicants.id, id)).limit(1);
  if (!r) return null;
  const [events, [cv], others] = await Promise.all([
    db.select().from(hrEvents).where(eq(hrEvents.applicantId, id)).orderBy(desc(hrEvents.createdAt)),
    db.select({ fileName: hrCvs.fileName, size: hrCvs.size, mime: hrCvs.mime }).from(hrCvs).where(eq(hrCvs.applicantId, id)),
    db.select({ id: hrApplicants.id, title: hrJobs.title, createdAt: hrApplicants.createdAt }).from(hrApplicants).innerJoin(hrJobs, eq(hrJobs.id, hrApplicants.jobId)).where(and(eq(hrApplicants.email, r.a.email), ne(hrApplicants.id, id))),
  ]);
  return { ...r, events, cv: cv ?? null, others };
}

export async function getCv(db: Db, id: string) {
  if (!isUuid(id)) return null;
  const [cv] = await db.select().from(hrCvs).where(eq(hrCvs.applicantId, id)).limit(1);
  return cv ?? null;
}

export async function setApplicantStatus(db: Db, id: string, status: string, actor: string): Promise<void> {
  if (!isUuid(id) || !(APPLICANT_STATUSES as readonly string[]).includes(status)) return;
  await db.transaction(async (tx) => {
    const [a] = await tx.select({ status: hrApplicants.status }).from(hrApplicants).where(eq(hrApplicants.id, id)).for("update");
    if (!a || a.status === status) return;
    await tx.update(hrApplicants).set({ status: status as ApplicantStatus }).where(eq(hrApplicants.id, id));
    await tx.insert(hrEvents).values({ applicantId: id, actor, kind: "status", fromValue: a.status, toValue: status });
  });
}

export async function addNote(db: Db, id: string, note: string, actor: string): Promise<void> {
  const text = note.trim().slice(0, 4000);
  if (!isUuid(id) || !text) return;
  await db.insert(hrEvents).values({ applicantId: id, actor, kind: "note", note: text });
}

/** Removes the person, their CV and their history. */
export async function deleteApplicant(db: Db, id: string): Promise<void> {
  if (isUuid(id)) await db.delete(hrApplicants).where(eq(hrApplicants.id, id));
}

/** Enforces what the apply form promises: details are deleted after KEEP_MONTHS, unless the person was hired. */
export async function purgeOldApplicants(db: Db, now = new Date()): Promise<number> {
  const cutoff = new Date(now);
  cutoff.setMonth(cutoff.getMonth() - KEEP_MONTHS);
  const gone = await db.delete(hrApplicants).where(and(lt(hrApplicants.createdAt, cutoff.toISOString()), ne(hrApplicants.status, "hired"))).returning({ id: hrApplicants.id });
  return gone.length;
}
