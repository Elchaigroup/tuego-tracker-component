import { desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import { hrApplicants, hrJobs, hrVisits } from "@/db/hr-schema";
import { JOB_STATUSES, PAY_TYPES, slugify } from "@/lib/hr";

export type HrJob = typeof hrJobs.$inferSelect;

const line = (max = 120) => z.string().trim().max(max).default("");
export const jobInput = z.object({
  title: z.string().trim().min(2).max(120),
  department: line(),
  location: line(),
  employmentType: line(),
  workplace: line(),
  salary: line(),
  payType: z.enum(PAY_TYPES).default("paid"),
  summary: line(300),
  description: line(10_000),
  requirements: line(10_000),
  questions: z.array(z.string().trim().min(1).max(300)).max(10),
  status: z.enum(JOB_STATUSES),
  campaigns: z.array(z.string().max(120)).max(100),
});
export type JobInput = z.infer<typeof jobInput>;

export function jobFromForm(fd: FormData) {
  const s = (k: string) => String(fd.get(k) ?? "");
  const payType = s("payType") || "paid";
  return jobInput.safeParse({
    payType,
    title: s("title"), department: s("department"), location: s("location"), employmentType: s("employmentType"),
    workplace: s("workplace"), salary: payType === "unpaid" ? "" : s("salary"), summary: s("summary"), description: s("description"), requirements: s("requirements"),
    questions: s("questions").split("\n").map((q) => q.trim()).filter(Boolean),
    status: s("status"),
    campaigns: fd.getAll("campaigns").map(String),
  });
}

export async function createJob(db: Db, input: JobInput, actor: string): Promise<HrJob> {
  const base = slugify(`${input.title} ${input.location}`);
  for (let n = 1; ; n++) {
    const [row] = await db
      .insert(hrJobs)
      .values({ ...input, slug: n === 1 ? base : `${base}-${n}`, createdBy: actor, publishedAt: input.status === "open" ? new Date().toISOString() : null })
      .onConflictDoNothing({ target: hrJobs.slug })
      .returning();
    if (row) return row;
    if (n > 50) throw new Error("Could not make a link for this job");
  }
}

/** The link (slug) never changes, so ads that already use it keep working. */
export async function updateJob(db: Db, id: string, input: JobInput): Promise<void> {
  const now = new Date().toISOString();
  await db
    .update(hrJobs)
    .set({ ...input, updatedAt: now, ...(input.status === "open" ? { publishedAt: sql`coalesce(${hrJobs.publishedAt}, ${now}::timestamptz)` } : {}) })
    .where(eq(hrJobs.id, id));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: string) => UUID.test(s);

export async function getJob(db: Db, id: string): Promise<HrJob | null> {
  if (!isUuid(id)) return null;
  const [j] = await db.select().from(hrJobs).where(eq(hrJobs.id, id)).limit(1);
  return j ?? null;
}

export async function getJobBySlug(db: Db, slug: string): Promise<HrJob | null> {
  const [j] = await db.select().from(hrJobs).where(eq(hrJobs.slug, slug)).limit(1);
  return j ?? null;
}

export const listJobs = (db: Db) => db.select().from(hrJobs).orderBy(desc(hrJobs.createdAt));
export const listOpenJobs = (db: Db) => db.select().from(hrJobs).where(eq(hrJobs.status, "open")).orderBy(desc(hrJobs.publishedAt));

/** Visits and applicants per job, all time. */
export async function jobCounts(db: Db): Promise<Map<string, { visits: number; applicants: number; unread: number }>> {
  const n = sql<number>`count(*)::int`;
  const [a, v] = await Promise.all([
    db.select({ jobId: hrApplicants.jobId, n, unread: sql<number>`(count(*) filter (where ${hrApplicants.status} = 'new'))::int` }).from(hrApplicants).groupBy(hrApplicants.jobId),
    db.select({ jobId: hrVisits.jobId, n }).from(hrVisits).where(eq(hrVisits.kind, "job")).groupBy(hrVisits.jobId),
  ]);
  const out = new Map<string, { visits: number; applicants: number; unread: number }>();
  const get = (id: string) => out.get(id) ?? out.set(id, { visits: 0, applicants: 0, unread: 0 }).get(id)!;
  for (const r of a) Object.assign(get(r.jobId), { applicants: r.n, unread: r.unread });
  for (const r of v) if (r.jobId) get(r.jobId).visits = r.n;
  return out;
}
