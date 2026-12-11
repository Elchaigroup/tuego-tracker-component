"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { isHr } from "@/lib/hr";
import { requireAdmin, requireUser } from "@/lib/session";
import { addNote, deleteApplicant, setApplicantStatus } from "@/server/hr/applicants";

const idOf = (fd: FormData) => String(fd.get("id") ?? "");

export async function setStatusAction(fd: FormData) {
  if (!isHr()) notFound();
  const user = await requireUser();
  await setApplicantStatus(getDb(), idOf(fd), String(fd.get("status") ?? ""), user.email);
  revalidatePath("/", "layout");
}

export async function addNoteAction(fd: FormData) {
  if (!isHr()) notFound();
  const user = await requireUser();
  await addNote(getDb(), idOf(fd), String(fd.get("note") ?? ""), user.email);
  revalidatePath(`/applicants/${idOf(fd)}`);
}

export async function deleteApplicantAction(fd: FormData) {
  if (!isHr()) notFound();
  await requireAdmin();
  await deleteApplicant(getDb(), idOf(fd));
  revalidatePath("/", "layout");
  redirect("/applicants?notice=deleted");
}
