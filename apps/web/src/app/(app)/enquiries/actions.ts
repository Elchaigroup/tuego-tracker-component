"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { brandDb } from "@/lib/brand";
import { requireUser } from "@/lib/session";
import { reviewInputFromForm, saveReview } from "@/server/enquiries";

export async function saveReviewAction(formData: FormData) {
  const user = await requireUser();
  const parsed = reviewInputFromForm(formData);
  if (!parsed.success) redirect(`/enquiries/${String(formData.get("enquiryId"))}?notice=invalid`);
  const { db } = await brandDb();
  // The reviewer list is shared by every brand.
  const changed = await saveReview(db, parsed.data, user.email, getDb());
  revalidatePath("/enquiries");
  redirect(`/enquiries/${parsed.data.enquiryId}?notice=${changed.length ? "saved" : "unchanged"}`);
}
