"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { PLATFORMS } from "@tuego/core";
import { getDb } from "@/db/client";
import { brandDb } from "@/lib/brand";
import { env } from "@/lib/env";
import { requireAdmin } from "@/lib/session";
import { randomToken } from "@/lib/crypto";
import { schema } from "@/db/client";
import { chooseAccount, disconnect } from "@/server/connections";
import { setCampaignUtm } from "@/server/reporting";
import { addReviewer, setReviewerActive } from "@/server/reviewers";
import { syncAnalytics } from "@/server/analytics";
import { syncRange } from "@/server/sync-range";
import { salesSyncRange, syncTuegoSales, TUEGO_SALES_BRANDS } from "@/server/tuego-sales";
import { DbSyncService } from "@/server/sync-service";

const platform = z.enum(PLATFORMS);
const done = (q = "saved=1") => {
  revalidatePath("/settings");
  redirect(`/settings?${q}`);
};

export async function addReviewerAction(fd: FormData) {
  const admin = await requireAdmin();
  const input = z
    .object({ email: z.email(), name: z.string().trim().max(200).optional(), role: z.enum(["admin", "reviewer"]) })
    .safeParse({ email: fd.get("email"), name: fd.get("name") || undefined, role: fd.get("role") });
  if (!input.success) return done("error=invalid_reviewer");
  try {
    await addReviewer(getDb(), input.data, admin.email);
  } catch {
    return done("error=reviewer_domain");
  }
  done();
}

export async function toggleReviewerAction(fd: FormData) {
  const admin = await requireAdmin();
  const email = String(fd.get("email") ?? "");
  if (email === admin.email) return done("error=self_deactivate");
  await setReviewerActive(getDb(), email, fd.get("active") === "true", admin.email);
  done();
}

export async function syncNowAction(fd: FormData) {
  const admin = await requireAdmin();
  const p = platform.parse(fd.get("platform"));
  const { db, brandId } = await brandDb();
  const job = await new DbSyncService(db, undefined, brandId).syncPlatform({ platform: p, range: syncRange(brandId, env.syncLookbackDays()) }, "manual", admin.email);
  done(`synced=${p}&job=${job.status}`);
}

/** Sync every enabled ad platform, GA4 and (NFC) TUEGO Sales now (the same work as the daily cron). */
const SYNC_RETURN = new Set(["/", "/ads"]);

export async function syncAllAction(fd?: FormData) {
  const admin = await requireAdmin();
  const { db, brandId } = await brandDb();
  const range = syncRange(brandId, env.syncLookbackDays());
  const jobs = await new DbSyncService(db, undefined, brandId).syncAll(range, "manual", admin.email);
  jobs.push(await syncAnalytics(db, range, "manual", admin.email, undefined, brandId));
  if (TUEGO_SALES_BRANDS.includes(brandId)) jobs.push(await syncTuegoSales(db, brandId, salesSyncRange(env.syncLookbackDays()), "manual", admin.email));
  const ok = jobs.filter((j) => j.status === "succeeded").length;
  const back = String(fd?.get("back") ?? "/");
  const to = SYNC_RETURN.has(back) ? back : "/";
  revalidatePath("/");
  revalidatePath("/ads");
  revalidatePath("/sales");
  redirect(`${to}?synced=${ok}of${jobs.length}`);
}

export async function syncAnalyticsAction() {
  const admin = await requireAdmin();
  const { db, brandId } = await brandDb();
  const job = await syncAnalytics(db, syncRange(brandId, env.syncLookbackDays()), "manual", admin.email, undefined, brandId);
  done(`synced=ga4&job=${job.status}`);
}

export async function disconnectAction(fd: FormData) {
  const admin = await requireAdmin();
  await disconnect((await brandDb()).db, platform.parse(fd.get("platform")), admin.email);
  done();
}

export async function chooseAccountAction(fd: FormData) {
  const admin = await requireAdmin();
  await chooseAccount((await brandDb()).db, platform.parse(fd.get("platform")), String(fd.get("accountId") ?? ""), admin.email);
  done();
}

export async function setCampaignUtmAction(fd: FormData) {
  await requireAdmin();
  const utm = String(fd.get("utmCampaign") ?? "").trim();
  await setCampaignUtm((await brandDb()).db, platform.parse(fd.get("platform")), String(fd.get("id") ?? ""), utm || null);
  done();
}

const origin = z.url().refine((u) => /^https?:\/\/[^/]+$/.test(u), "an origin is scheme and host only");

/** Website forms: a site key for the selected brand. The same address again keeps its key and updates its origins. */
export async function createSiteAction(fd: FormData) {
  await requireAdmin();
  const { db, brand } = await brandDb();
  const slug = String(fd.get("slug") ?? "").trim().toLowerCase();
  const origins = String(fd.get("origins") ?? "")
    .split(/[\s,]+/)
    .filter(Boolean)
    .map((o) => o.replace(/\/$/, ""));
  if (!/^[a-z0-9.-]{3,100}$/.test(slug) || !origins.length || !origins.every((o) => origin.safeParse(o).success)) {
    return done("error=site_invalid#sites");
  }
  await db
    .insert(schema.sites)
    .values({ slug, name: `${brand.name} website`, siteKey: `tsk_${randomToken(18)}`, allowedOrigins: origins })
    .onConflictDoUpdate({ target: schema.sites.slug, set: { allowedOrigins: origins, active: true } });
  done("saved=site#sites");
}
