"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { NFC_QUALIFICATION } from "@tuego/ui";
import { getDb } from "@/db/client";
import { brandDb } from "@/lib/brand";
import { listPath } from "@/lib/pages";
import { requireUser } from "@/lib/session";
import { ChecklistIncompleteError, followUpInputFromForm, reviewInputFromForm, saveReview, setEnquiryTestStatus, setFollowUp, testStatusInputFromForm } from "@/server/enquiries";

export async function saveReviewAction(formData: FormData) {
  const user = await requireUser();
  const parsed = reviewInputFromForm(formData);
  if (!parsed.success) redirect(`/enquiries/${String(formData.get("enquiryId"))}?notice=invalid`);
  const { db, brandId } = await brandDb();
  // On NFC's dealer applications the checklist must be answered before a decision either way (executive approver,
  // 22 Dec 2026); the server reads the enquiry's form from the database.
  const checklist =
    brandId === "nfc" ? { points: NFC_QUALIFICATION.checklist.length, forms: NFC_QUALIFICATION.answeredForms ?? [] } : undefined;
  let changed: string[];
  try {
    // The reviewer list is shared by every brand.
    changed = await saveReview(db, parsed.data, user.email, getDb(), checklist);
  } catch (error) {
    if (error instanceof ChecklistIncompleteError) redirect(`/enquiries/${parsed.data.enquiryId}?notice=checklist`);
    throw error;
  }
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
