import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { getDb } from "@/db/client";
import { env } from "@/lib/env";
import { findReviewer } from "@/server/reviewers";

export interface CurrentUser {
  email: string;
  name: string | null;
  role: "admin" | "reviewer";
}

/** With AUTH_DISABLED=true there is no sign-in: every visitor acts as this internal admin. */
function internalUser(): CurrentUser {
  return { email: env.internalUserEmail(), name: "Internal", role: "admin" };
}

/** True on the public careers address (Caddy sets this header there). Nobody is ever signed in on it, even with sign-in off. */
const onPublicSite = async () => (await headers()).has("x-public-site");

/** The signed-in, active reviewer, or a redirect to /signin. */
export async function requireUser(): Promise<CurrentUser> {
  if (await onPublicSite()) notFound();
  if (env.authDisabled()) return internalUser();
  const session = await auth();
  const email = session?.user?.email?.toLowerCase();
  if (!email) redirect("/signin");
  const r = await findReviewer(getDb(), email);
  if (!r?.active) redirect("/signin?error=AccessDenied");
  return { email, name: r.name, role: r.role };
}

export async function requireAdmin(): Promise<CurrentUser> {
  const u = await requireUser();
  if (u.role !== "admin") throw new Error("Only admins can do this.");
  return u;
}

/** For route handlers: the current active reviewer or null. */
export async function currentUser(): Promise<CurrentUser | null> {
  if (await onPublicSite()) return null;
  if (env.authDisabled()) return internalUser();
  const session = await auth();
  const email = session?.user?.email?.toLowerCase();
  if (!email) return null;
  const r = await findReviewer(getDb(), email);
  return r?.active ? { email, name: r.name, role: r.role } : null;
}
