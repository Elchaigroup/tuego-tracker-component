"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { BRAND_COOKIE } from "@/lib/brand";
import { isBrandId } from "@/lib/brands";
import { refreshCompanies } from "@/server/companies";

const SECTIONS = new Set(["", "enquiries", "ads", "insights", "ask", "settings"]);

/** Header brand switcher: remember the brand for a year and reopen the same section for it. */
export async function setBrandAction(fd: FormData) {
  const brand = fd.get("brand");
  await refreshCompanies();
  if (!isBrandId(brand)) return;
  (await cookies()).set(BRAND_COOKIE, brand, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  revalidatePath("/", "layout");
  // A record page (an enquiry, an analysis) belongs to the old brand, so go to the section's start.
  const section = String(fd.get("path") ?? "/").split("/")[1] ?? "";
  redirect(SECTIONS.has(section) ? `/${section}` : "/");
}
