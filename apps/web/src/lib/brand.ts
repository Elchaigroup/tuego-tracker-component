import { cookies } from "next/headers";
import { getDb, type Db } from "@/db/client";
import { refreshCompanies } from "@/server/companies";
import { brandById, DEFAULT_BRAND, isBrandId, type Brand, type BrandId } from "./brands";

export const BRAND_COOKIE = "tt_brand";

/** The brand picked in the header switcher (a cookie). TUEGO by default. */
export async function getBrandId(): Promise<BrandId> {
  await refreshCompanies();
  const v = (await cookies()).get(BRAND_COOKIE)?.value;
  return isBrandId(v) ? v : DEFAULT_BRAND;
}

/** The current brand and its database. */
export async function brandDb(): Promise<{ brand: Brand; brandId: BrandId; db: Db }> {
  const brandId = await getBrandId();
  return { brand: brandById(brandId), brandId, db: getDb(brandId) };
}
