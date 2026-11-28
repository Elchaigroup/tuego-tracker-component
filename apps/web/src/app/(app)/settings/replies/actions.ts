"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { brandDb } from "@/lib/brand";
import { getT } from "@/lib/i18n";
import { requireAdmin } from "@/lib/session";
import { REPLY_TOPICS, createApiKey, revokeApiKey, saveTemplate } from "@/server/team-api";
import { saveSignature, signatureInput } from "@/server/reply-signature";

const PATH = "/settings/replies";

export async function saveSignatureAction(fd: FormData) {
  const admin = await requireAdmin();
  const input = signatureInput.safeParse({ html: fd.get("html") ?? "", text: fd.get("text") ?? "" });
  if (!input.success) redirect(`${PATH}?error=invalid_signature#signature`);
  const { db } = await brandDb();
  await saveSignature(db, input.data, admin.email);
  revalidatePath(PATH);
  redirect(`${PATH}?signature_saved=1#signature`);
}

export async function saveTemplateAction(fd: FormData) {
  const admin = await requireAdmin();
  const input = z
    .object({ topic: z.enum(REPLY_TOPICS), subject: z.string().max(300), body: z.string().max(10_000) })
    .safeParse({ topic: fd.get("topic"), subject: fd.get("subject") ?? "", body: fd.get("body") ?? "" });
  if (!input.success) redirect(`${PATH}?error=invalid_template`);
  const { db } = await brandDb();
  await saveTemplate(db, input.data.topic, input.data.subject, input.data.body, admin.email);
  revalidatePath(PATH);
  redirect(`${PATH}?saved=${input.data.topic}#reply-${input.data.topic}`);
}

/** Returns the new key once, for the page to show; it cannot be read again. */
export async function createKeyAction(_prev: { key?: string; error?: string } | null, fd: FormData): Promise<{ key?: string; error?: string }> {
  const admin = await requireAdmin();
  const name = z.string().trim().min(1).max(100).safeParse(fd.get("name"));
  if (!name.success) return { error: (await getT()).t("Give the key a name, e.g. the team or system that uses it.") };
  const { db } = await brandDb();
  const { key } = await createApiKey(db, name.data, admin.email);
  revalidatePath(PATH);
  return { key };
}

export async function revokeKeyAction(fd: FormData) {
  const admin = await requireAdmin();
  const id = z.uuid().safeParse(fd.get("id"));
  if (!id.success) redirect(`${PATH}?error=invalid_key`);
  const { db } = await brandDb();
  await revokeApiKey(db, id.data, admin.email);
  revalidatePath(PATH);
  redirect(`${PATH}#keys`);
}
