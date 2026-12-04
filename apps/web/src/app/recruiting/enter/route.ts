import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { BRAND_COOKIE } from "@/lib/brand";

/** A direct link to /recruiting lands here first, so the header and navigation are Recruiting's, not the last brand's. */
export async function GET(req: Request) {
  (await cookies()).set(BRAND_COOKIE, "recruiting", { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  redirect("/recruiting" + new URL(req.url).search);
}
