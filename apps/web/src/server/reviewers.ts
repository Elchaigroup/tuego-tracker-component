import { asc, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { auditLog, reviewers } from "@/db/schema";
import { env } from "@/lib/env";

export type ReviewerRecord = typeof reviewers.$inferSelect;

export function emailInAllowedDomain(email: string): boolean {
  return email.toLowerCase().endsWith(`@${env.allowedEmailDomain()}`);
}

export async function listReviewers(db: Db): Promise<ReviewerRecord[]> {
  return db.select().from(reviewers).orderBy(asc(reviewers.email));
}

export async function findReviewer(db: Db, email: string): Promise<ReviewerRecord | null> {
  const [r] = await db.select().from(reviewers).where(eq(reviewers.email, email.toLowerCase())).limit(1);
  return r ?? null;
}

/**
 * Sign-in gate: the email must be on the allowed domain and an active reviewer.
 * ADMIN_EMAILS bootstraps the first admins: they are added on first sign-in.
 */
export async function authorizeSignIn(db: Db, email: string, name?: string | null): Promise<ReviewerRecord | null> {
  const e = email.toLowerCase();
  if (!emailInAllowedDomain(e)) return null;
  let r = await findReviewer(db, e);
  if (!r && env.adminEmails().includes(e)) {
    const [created] = await db.insert(reviewers).values({ email: e, name: name ?? null, role: "admin", addedBy: "ADMIN_EMAILS" }).returning();
    r = created ?? null;
  }
  if (!r || !r.active) return null;
  await db.update(reviewers).set({ lastSignInAt: new Date().toISOString(), name: r.name ?? name ?? null }).where(eq(reviewers.email, e));
  return r;
}

export async function addReviewer(db: Db, input: { email: string; name?: string | null; role: "admin" | "reviewer" }, actor: string) {
  const email = input.email.trim().toLowerCase();
  if (!emailInAllowedDomain(email)) throw new Error(`Reviewers must have an @${env.allowedEmailDomain()} address.`);
  await db
    .insert(reviewers)
    .values({ email, name: input.name || null, role: input.role, addedBy: actor })
    .onConflictDoUpdate({ target: reviewers.email, set: { active: true, role: input.role, name: input.name || null } });
  await db.insert(auditLog).values({ actor, entity: "reviewer", entityId: email, field: "added", fromValue: null, toValue: input.role });
}

export async function setReviewerActive(db: Db, email: string, active: boolean, actor: string) {
  await db.update(reviewers).set({ active }).where(eq(reviewers.email, email.toLowerCase()));
  await db.insert(auditLog).values({ actor, entity: "reviewer", entityId: email, field: "active", fromValue: !active, toValue: active });
}
