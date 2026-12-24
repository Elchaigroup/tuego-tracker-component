import { expect, it } from "vitest";
import { auditLog, reviewers, sites } from "@/db/schema";
import { countEnquiries, listEnquiries, reviewInputFromForm, saveReview } from "@/server/enquiries";
import { handleIngestPost } from "@/server/ingest";
import { storeBuyerEnquiry, testBrandDb, testDb } from "./helpers";

it("keeps new dealer applications in the NFC queue once and preserves their reviewer on replay", async () => {
  const nfc = await testBrandDb("nfc");
  const people = await testDb();
  try {
    const key = crypto.randomUUID();
    const [site] = await nfc.db.insert(sites).values({ slug: "nfcars.ai", name: "NFC QA", siteKey: key, allowedOrigins: [] }).returning();
    const actor = "reviewer@example.test";
    await people.db.insert(reviewers).values({ email: actor });
    const dealer = {
      submission_id: crypto.randomUUID(), submitted_at: new Date().toISOString(), site: "nfcars.ai",
      form: "pilot_application", fields: { work_email: "dealer@staging-nfc.internal", company: "Synthetic Motors" },
      consent: { analytics: false, marketing: false },
    };
    const post = (body: unknown) => handleIngestPost(nfc.db, new Request("http://localhost/api/ingest/enquiries", {
      method: "POST", headers: { "Content-Type": "application/json", "X-Site-Key": key }, body: JSON.stringify(body),
    }));
    expect((await post(dealer)).status).toBe(201);
    // A buyer request stored as a full enquiry before those were refused stays out of the dealer queue.
    await storeBuyerEnquiry(nfc.db, site!, { workEmail: "buyer@staging-nfc.internal", submittedAt: new Date().toISOString() });
    const queue = { form: "pilot_application", status: "new" } as const;
    expect(await countEnquiries(nfc.db, { status: "new" })).toBe(2);
    expect(await countEnquiries(nfc.db, queue)).toBe(1);
    const [entry] = await listEnquiries(nfc.db, queue);
    expect(entry).toMatchObject({ company: "Synthetic Motors", reviewer: null });
    const fields = new FormData();
    fields.set("enquiryId", entry!.id);
    fields.set("status", "new");
    fields.set("reviewer", actor);
    const parsed = reviewInputFromForm(fields);
    if (!parsed.success) throw parsed.error;
    expect(await saveReview(nfc.db, parsed.data, actor, people.db)).toEqual(["reviewer"]);
    expect(await saveReview(nfc.db, parsed.data, actor, people.db)).toEqual([]);
    expect((await post(dealer)).status).toBe(200);
    expect(await countEnquiries(nfc.db, queue)).toBe(1);
    expect(await listEnquiries(nfc.db, queue)).toMatchObject([{ id: entry!.id, reviewer: actor }]);
    expect(await listEnquiries(nfc.db, { form: "buyer_request", status: "new" })).toMatchObject([{ reviewer: null }]);
    expect((await nfc.db.select().from(auditLog)).filter((row) => row.entityId === entry!.id && row.field === "reviewer")).toHaveLength(1);
  } finally {
    await people.close();
    await nfc.close();
  }
});
