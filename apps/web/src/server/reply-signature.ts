import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import { auditLog, replySignatures } from "@/db/schema";
import { SIGNATURE_HTML_LIMIT, SIGNATURE_TEXT_LIMIT } from "@/lib/reply-signature";

export const signatureInput = z.object({
  html: z.string().trim().max(SIGNATURE_HTML_LIMIT),
  text: z.string().trim().max(SIGNATURE_TEXT_LIMIT),
}).refine(({ html, text }) => Boolean(html) === Boolean(text), { message: "Provide both HTML and plain text, or clear both to remove the signature." });

/** The supplied database is already scoped to the selected brand. */
export async function getSignature(db: Db) {
  const [row] = await db.select().from(replySignatures).where(eq(replySignatures.id, "default")).limit(1);
  return row ?? null;
}

export async function saveSignature(db: Db, input: { html: string; text: string }, actor: string) {
  const data = signatureInput.parse(input);
  await db.transaction(async (tx) => {
    if (!data.html) {
      await tx.delete(replySignatures).where(eq(replySignatures.id, "default"));
    } else {
      const row = { id: "default", ...data, updatedBy: actor, updatedAt: new Date().toISOString() };
      await tx.insert(replySignatures).values(row).onConflictDoUpdate({ target: replySignatures.id, set: row });
    }
    await tx.insert(auditLog).values({ actor, entity: "reply_signature", entityId: "default", field: "saved", toValue: { enabled: Boolean(data.html) } });
  });
}
