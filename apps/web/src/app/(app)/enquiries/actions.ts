"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { requireUser } from "@/lib/session";
import { reviewInputFromForm, saveReview } from "@/server/enquiries";

export async function saveReviewAction(formData: FormData) {
  const user = await requireUser();
  const parsed = reviewInputFromForm(formData);
  if (!parsed.success) redirect(`/enquiries/${String(formData.get("enquiryId"))}?notice=invalid`);
  const changed = await saveReview(getDb(), parsed.data, user.email);
  revalidatePath("/enquiries");
  redirect(`/enquiries/${parsed.data.enquiryId}?notice=${changed.length ? "saved" : "unchanged"}`);
}
