"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { brandDb } from "@/lib/brand";
import { listPath } from "@/lib/pages";
import { requireUser } from "@/lib/session";
import { followUpInputFromForm, reviewInputFromForm, saveReview, setEnquiryTestStatus, setFollowUp, testStatusInputFromForm } from "@/server/enquiries";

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

export async function setEnquiryTestStatusAction(formData: FormData) {
  const user = await requireUser();
  const parsed = testStatusInputFromForm(formData);
  if (!parsed.success) redirect("/enquiries");
  const { db } = await brandDb();
  const notice = await setEnquiryTestStatus(db, parsed.data, user.email);
  if (notice === "missing") redirect("/enquiries");
  // From the list (Remove / Undo): go back to the same page of the list, with a notice.
  const returnTo = listPath(formData.get("returnTo"));
  const detailPath = `/enquiries/${parsed.data.enquiryId}`;
  revalidatePath(detailPath);
  if (notice === "test_marked" || notice === "test_restored") {
    revalidatePath("/enquiries");
    revalidatePath("/");
    revalidatePath("/ads");
    revalidatePath("/report");
  }
  if (returnTo) {
    const sep = returnTo.includes("?") ? "&" : "?";
    redirect(`${returnTo}${sep}${parsed.data.isTest ? "removed" : "restored"}=${parsed.data.enquiryId}&notice=${notice}`);
  }
  redirect(`${detailPath}?notice=${notice}`);
}

export async function saveFollowUpAction(formData: FormData) {
  const user = await requireUser();
  const parsed = followUpInputFromForm(formData);
  if (!parsed.success) redirect("/enquiries");
  const { db } = await brandDb();
  const changed = await setFollowUp(db, parsed.data, user.email);
  const detailPath = `/enquiries/${parsed.data.enquiryId}`;
  revalidatePath(detailPath);
  revalidatePath("/enquiries");
  redirect(`${detailPath}?notice=${changed.length ? "follow_up_saved" : "unchanged"}#follow-up`);
}
