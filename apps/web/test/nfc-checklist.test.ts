import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { enquiries } from "@/db/schema";
import { ChecklistIncompleteError, listAudit, reviewInputFromForm, saveReview, type ReviewInput } from "@/server/enquiries";
import { handleIngestPost } from "@/server/ingest";
import { payload, post, seedSite, testDb } from "./helpers";

// NFC's checklist has three points; on a dealer application a decision either way needs a "yes" or "no" to each
// (executive approver, 22 Dec 2026).
const NFC = { points: 3, forms: ["pilot_application"] } as const;

let db: Db;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await testDb());
  await seedSite(db);
});
afterAll(() => close());

/** An enquiry stored as `form`: the review rule reads the form from the database. */
async function newEnquiry(email: string, form: "pilot_application" | "buyer_request" | "walkthrough" = "pilot_application") {
  const res = await handleIngestPost(db, post(payload({}, { work_email: email })));
  const { submission_id } = await res.json();
  const [e] = await db.update(enquiries).set({ form }).where(eq(enquiries.submissionId, submission_id)).returning();
  return e!;
}

function review(enquiryId: string, over: Partial<ReviewInput>): ReviewInput {
  return { enquiryId, reviewer: null, status: "new", reason: null, salesConversationHeld: false, agreedNextStep: null, decisionRole: "unknown", workflowFit: "unknown", ...over };
}

describe("NFC checklist before a qualification decision", () => {
  it("saves a dealer application left untouched as unchanged: no point answered is stored as none", async () => {
    const e = await newEnquiry("checklist-untouched@dealer.ae");
    const form = new FormData();
    form.set("enquiryId", e.id);
    form.set("status", "new");
    form.set("checklistCount", "3");
    const parsed = reviewInputFromForm(form);
    if (!parsed.success) throw parsed.error;
    expect(parsed.data.checklistAnswers).toBeNull();
    expect(await saveReview(db, parsed.data, "reviewer@elchaigroup.com", db, NFC)).toEqual([]);
    expect(await listAudit(db, "enquiry", e.id)).toEqual([]);
  });

  it("refuses a qualified or not-qualified decision without every point answered, and saves nothing", async () => {
    const e = await newEnquiry("checklist-refused@dealer.ae");
    for (const [status, checklistAnswers] of [
      ["qualified", undefined],
      ["qualified", "yes,yes"],
      ["not_qualified", ""],
      ["not_qualified", "yes,,no"],
    ] as const) {
      await expect(saveReview(db, review(e.id, { status, checklistAnswers }), "reviewer@elchaigroup.com", db, NFC)).rejects.toBeInstanceOf(ChecklistIncompleteError);
    }
    const [after] = await db.select().from(enquiries).where(eq(enquiries.id, e.id));
    expect(after!.status).toBe("new");
    expect(after!.checklistAnswers).toBeNull();
    expect(await listAudit(db, "enquiry", e.id)).toEqual([]);
  });

  it("saves a decision either way once every point is answered, and logs the answers", async () => {
    const yes = await newEnquiry("checklist-yes@dealer.ae");
    expect(await saveReview(db, review(yes.id, { status: "qualified", checklistAnswers: "yes,yes,no" }), "reviewer@elchaigroup.com", db, NFC)).toEqual(["status", "checklistAnswers"]);

    const no = await newEnquiry("checklist-no@dealer.ae");
    await saveReview(db, review(no.id, { status: "not_qualified", checklistAnswers: "no,yes,no" }), "reviewer@elchaigroup.com", db, NFC);
    const [saved] = await db.select().from(enquiries).where(eq(enquiries.id, no.id));
    expect(saved).toMatchObject({ status: "not_qualified", checklistAnswers: "no,yes,no" });
    const audit = await listAudit(db, "enquiry", no.id);
    expect(audit.find((a) => a.field === "checklistAnswers")).toMatchObject({ from: null, to: "no,yes,no" });
  });

  it("lets a record stay not yet assessed with the checklist partly answered", async () => {
    const e = await newEnquiry("checklist-later@dealer.ae");
    expect(await saveReview(db, review(e.id, { status: "new", checklistAnswers: "yes,," }), "reviewer@elchaigroup.com", db, NFC)).toEqual(["checklistAnswers"]);
  });

  it("asks nothing of a buyer request: the points are about the dealer", async () => {
    const e = await newEnquiry("checklist-buyer@person.ae", "buyer_request");
    expect(await saveReview(db, review(e.id, { status: "not_qualified" }), "reviewer@elchaigroup.com", db, NFC)).toEqual(["status"]);
  });

  it("goes by the stored form, not by answers sent with the request", async () => {
    const e = await newEnquiry("checklist-walkthrough@acme.ae", "walkthrough");
    expect(await saveReview(db, review(e.id, { status: "qualified" }), "reviewer@elchaigroup.com", db, NFC)).toEqual(["status"]);
  });

  it("asks nothing of a brand without an answered checklist", async () => {
    const e = await newEnquiry("checklist-tuego@acme.ae");
    expect(await saveReview(db, review(e.id, { status: "qualified" }), "reviewer@elchaigroup.com")).toEqual(["status"]);
  });
});

describe("reading the checklist from the review form", () => {
  function form(entries: Record<string, string>) {
    const fd = new FormData();
    fd.set("enquiryId", "6f9619ff-8b86-4d01-b42d-00c04fc964ff");
    fd.set("status", "qualified");
    for (const [k, v] of Object.entries(entries)) fd.set(k, v);
    return fd;
  }

  it("keeps the answers in order, with an empty place for a point not answered", () => {
    const parsed = reviewInputFromForm(form({ checklistCount: "3", checklist_0: "yes", checklist_2: "no" }));
    expect(parsed.success && parsed.data.checklistAnswers).toBe("yes,,no");
  });

  it("has no answers without a checklist, and ignores anything but yes or no", () => {
    const none = reviewInputFromForm(form({ checklist_0: "yes" }));
    expect(none.success && none.data.checklistAnswers).toBeUndefined();
    const odd = reviewInputFromForm(form({ checklistCount: "2", checklist_0: "maybe", checklist_1: "no" }));
    expect(odd.success && odd.data.checklistAnswers).toBe(",no");
  });
});
