import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { enquiries, rateLimits } from "@/db/schema";
import { filterConditions, followUpInputFromForm, listAudit, setFollowUp } from "@/server/enquiries";
import { handleIngestPost } from "@/server/ingest";
import { payload, post, seedSite, testDb } from "./helpers";

let db: Db;
let close: () => Promise<void>;
let id: string;

beforeAll(async () => {
  ({ db, close } = await testDb());
  await seedSite(db);
  await db.delete(rateLimits);
  const body = payload({}, { work_email: "follow.up@acme.ae" });
  await handleIngestPost(db, post(body, { "X-Forwarded-For": "192.0.2.90" }));
  const [row] = await db.select().from(enquiries).where(eq(enquiries.submissionId, body.submission_id));
  id = row!.id;
});
afterAll(() => close());

const row = async () => (await db.select().from(enquiries).where(eq(enquiries.id, id)))[0]!;

describe("follow-up", () => {
  it("starts as not contacted", async () => {
    const r = await row();
    expect(r.followUp).toBe("open");
    expect(r.contactedAt).toBeNull();
  });

  it("stamps who contacted the lead and keeps that stamp when it is completed later", async () => {
    expect(await setFollowUp(db, { enquiryId: id, state: "contacted", note: "Called, walkthrough on 3 Dec" }, "ana@elchaigroup.com")).toEqual(["followUp", "followUpNote"]);
    const contacted = await row();
    expect(contacted).toMatchObject({ followUp: "contacted", contactedBy: "ana@elchaigroup.com", completedAt: null });

    await setFollowUp(db, { enquiryId: id, state: "completed", note: "Contract signed" }, "omar@elchaigroup.com");
    const done = await row();
    expect(done).toMatchObject({ followUp: "completed", contactedBy: "ana@elchaigroup.com", completedBy: "omar@elchaigroup.com", followUpNote: "Contract signed" });
    expect(done.contactedAt).toBe(contacted.contactedAt);

    // Saving again with only a note change keeps who completed it.
    await setFollowUp(db, { enquiryId: id, state: "completed", note: "Contract signed, invoice sent" }, "ana@elchaigroup.com");
    expect((await row()).completedBy).toBe("omar@elchaigroup.com");

    const audit = await listAudit(db, "enquiry", id);
    expect(audit.filter((a) => a.field === "followUp").map((a) => a.to)).toEqual(expect.arrayContaining(["contacted", "completed"]));
  });

  it("changes nothing when nothing changed, and clears the stamps when reopened", async () => {
    expect(await setFollowUp(db, { enquiryId: id, state: "completed", note: "Contract signed, invoice sent" }, "x@elchaigroup.com")).toEqual([]);
    await setFollowUp(db, { enquiryId: id, state: "open", note: null }, "ana@elchaigroup.com");
    expect(await row()).toMatchObject({ followUp: "open", contactedAt: null, contactedBy: null, completedAt: null, completedBy: null });
  });

  it("filters the list by follow-up and rejects unknown states", async () => {
    await setFollowUp(db, { enquiryId: id, state: "contacted", note: null }, "ana@elchaigroup.com");
    const hits = await db.select({ id: enquiries.id }).from(enquiries).where(and(...filterConditions({ followUp: "contacted" })));
    expect(hits.map((h) => h.id)).toContain(id);
    const fd = new FormData();
    fd.set("enquiryId", id);
    fd.set("followUpState", "won");
    expect(followUpInputFromForm(fd).success).toBe(false);
  });
});
