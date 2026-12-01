import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb, type Db } from "@/db/client";
import { brandById, DEFAULT_BRAND, isBrandId, type Brand, type BrandId } from "./brands";

export const BRAND_COOKIE = "tt_brand";

/** The brand picked in the header switcher (a cookie). TUEGO by default. */
export async function getBrandId(): Promise<BrandId> {
  const v = (await cookies()).get(BRAND_COOKIE)?.value;
  return isBrandId(v) ? v : DEFAULT_BRAND;
}

/** The current brand and its database. */
export async function brandDb(): Promise<{ brand: Brand; brandId: BrandId; db: Db }> {
  const brandId = await getBrandId();
  return { brand: brandById(brandId), brandId, db: getDb(brandId) };
}

/** For the commercial pages: Recruiting has its own view and none of their forms, statuses or replies. */
export async function commercialBrandDb() {
  const current = await brandDb();
  if (current.brandId === "recruiting") redirect("/recruiting");
  return current;
}
