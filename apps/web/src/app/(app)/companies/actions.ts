"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { BRAND_COOKIE, brandDb } from "@/lib/brand";
import { isHr } from "@/lib/hr";
import { requireAdmin } from "@/lib/session";
import { addCompany, readLogo, updateCompany, type Logo } from "@/server/companies";

/** The uploaded logo, if any: null when none was chosen, an error code when it is not a PNG, JPEG or WebP under 800 KB. */
async function uploadedLogo(fd: FormData): Promise<Logo | null | "too_big" | "not_an_image"> {
  const file = fd.get("logo");
  if (!(file instanceof File) || file.size === 0) return null;
  return readLogo(Buffer.from(await file.arrayBuffer()));
}

const name = z.string().trim().min(1).max(60);

/** "+ Add company": the company, its own tables and its logo; then its Settings to fill in. */
export async function addCompanyAction(fd: FormData) {
  const admin = await requireAdmin();
  if (isHr()) redirect("/");
  const n = name.safeParse(fd.get("name"));
  if (!n.success) redirect("/companies/new?error=name");
  const logo = await uploadedLogo(fd);
  if (typeof logo === "string") redirect(`/companies/new?error=${logo}`);
  const id = await addCompany(n.data, logo, admin.email);
  (await cookies()).set(BRAND_COOKIE, id, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  revalidatePath("/", "layout");
  redirect("/settings?added=1#company");
}

const settings = z.object({
  name,
  about: z.string().trim().max(1000),
  website: z.string().trim().max(200),
  ga4PropertyId: z.string().trim().regex(/^\d{0,20}$/),
  morningAnalysis: z.boolean(),
});

/** Settings → Company, for a company added from the brand menu. */
export async function saveCompanyAction(fd: FormData) {
  await requireAdmin();
  const { brand } = await brandDb();
  if (!brand.added) redirect("/settings?error=built_in_company#company");
  const s = settings.safeParse({
    name: fd.get("name"),
    about: fd.get("about") ?? "",
    website: fd.get("website") ?? "",
    ga4PropertyId: fd.get("ga4PropertyId") ?? "",
    morningAnalysis: fd.get("morningAnalysis") === "on",
  });
  if (!s.success) redirect("/settings?error=company_settings#company");
  const logo = await uploadedLogo(fd);
  if (typeof logo === "string") redirect(`/settings?error=logo_${logo}#company`);
  await updateCompany(brand.id, s.data, logo);
  revalidatePath("/", "layout");
  redirect("/settings?saved=company#company");
}
