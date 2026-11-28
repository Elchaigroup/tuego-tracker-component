import { enquiryPayloadSchema } from "@tuego/core";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { Db } from "@/db/client";
import { adCampaigns, adInsightsDaily, contacts, enquiries } from "@/db/schema";
import {
  getEnquiry,
  listAudit,
  listAutomaticTestEnquiries,
  listEnquiries,
  listRecentLeads,
  saveReview,
  setEnquiryTestStatus,
  testStatusInputFromForm,
} from "@/server/enquiries";
import { ingestEnquiry } from "@/server/ingest";
import { loadReportData } from "@/server/report-data";
import { payload, seedSite, testDb } from "./helpers";

const actor = "reviewer@elchaigroup.com";
const range = { from: "2026-11-20", to: "2026-11-21" };

async function findEnquiry(db: Db, submissionId: string) {
  const [row] = await db.select().from(enquiries).where(eq(enquiries.submissionId, submissionId));
  if (!row) throw new Error("The test enquiry was not inserted");
  return row;
}

describe("manual test classification", () => {
  it("excludes a qualified test from the dashboard and reports, then restores it with the audit intact", async () => {
    const { db, close } = await testDb();
    try {
      const site = await seedSite(db);
      const first = enquiryPayloadSchema.parse(payload({
        submitted_at: "2026-11-19T20:00:00.000Z", // Midnight on the first day in Dubai.
        consent: { analytics: false, marketing: false },
      }));
      const second = enquiryPayloadSchema.parse(payload({ submitted_at: "2026-11-21T09:30:00.000Z" }));
      const meta = { ip: null, userAgent: null };
      const firstMeta = { ...meta, now: new Date(first.submitted_at) };
      const receipt = await ingestEnquiry(db, site, first, firstMeta);
      expect(await ingestEnquiry(db, site, first, firstMeta)).toEqual({ created: false, result: receipt.result });
      const secondReceipt = await ingestEnquiry(db, site, second, { ...meta, now: new Date(second.submitted_at) });
      const entry = await findEnquiry(db, first.submission_id);
      expect(entry).toMatchObject({ consentAnalytics: false, consentMarketing: false });
      await saveReview(db, {
        enquiryId: entry.id, reviewer: null, status: "qualified", reason: "Demo completed", salesConversationHeld: true, walkthroughHeld: true,
        agreedNextStep: "Review the walkthrough findings", decisionRole: "decision_maker", workflowFit: "fits",
      }, actor);
      await db.insert(adCampaigns).values({ platform: "linkedin", id: "launch", name: "TUEGO Launch", utmCampaign: "tuego_launch" });
      await db.insert(adInsightsDaily).values({ platform: "linkedin", campaignId: "launch", date: range.from, spend: 120 });

      const readReport = () => loadReportData(db, range);
      const readContact = () => db.query.contacts.findFirst({ where: eq(contacts.id, entry.contactId) });
      const change = (isTest: boolean) => setEnquiryTestStatus(db, { enquiryId: entry.id, isTest }, actor);
      const before = await readReport();
      expect(before.all).toMatchObject({ enquiries: 2, qualifiedContacts: 1, repeatContacts: 1 });
      expect(before.report.campaigns[0]).toMatchObject({ spend: 120, costPerQualified: 120, walkthroughsHeld: 1 });

      expect(await change(true)).toBe("test_marked");
      expect(await change(true)).toBe("unchanged");
      expect(await getEnquiry(db, entry.id)).toMatchObject({ canRestoreTest: true, enquiry: { test: true, review: { status: "qualified", reason: "Demo completed" } } });
      expect((await listEnquiries(db, { test: "only" })).map((e) => e.id)).toEqual([entry.id]);
      expect((await listEnquiries(db, {})).map((e) => e.id)).not.toContain(entry.id);
      expect(await listAutomaticTestEnquiries(db)).toEqual([]);
      expect(await readContact()).toMatchObject({ enquiryCount: 1 });
      expect((await listRecentLeads(db, range, "all")).counts).toEqual({ review: 1, qualified: 0, all: 1 });
      const excluded = await readReport();
      expect(excluded.all).toMatchObject({ enquiries: 1, qualifiedContacts: 0, repeatContacts: 0 });
      expect(excluded.report.campaigns[0]).toMatchObject({ spend: 120, enquiries: 1, qualifiedContacts: 0, costPerQualified: null, walkthroughsHeld: 0 });
      expect(excluded.daily.enquiries).toEqual([0, 1]);
      expect(await ingestEnquiry(db, site, second, meta)).toEqual({ created: false, result: secondReceipt.result });

      expect(await change(false)).toBe("test_restored");
      expect(await readContact()).toMatchObject({ enquiryCount: 2 });
      expect((await readReport()).report.campaigns[0]).toMatchObject({ spend: 120, enquiries: 2, qualifiedContacts: 1, costPerQualified: 120 });
      const audit = await listAudit(db, "enquiry", entry.id);
      const classifications = audit.filter((event) => event.field === "isTest");
      expect(classifications).toHaveLength(2);
      expect(classifications).toEqual(expect.arrayContaining([
        expect.objectContaining({ actor, from: false, to: true }),
        expect.objectContaining({ actor, from: true, to: false }),
      ]));
      expect(audit).toContainEqual(expect.objectContaining({ actor, field: "status", to: "qualified" }));
    } finally {
      await close();
    }
  });

  it("keeps automatically flagged records excluded and eligible for the existing cleanup", async () => {
    const { db, close } = await testDb();
    try {
      const site = await seedSite(db);
      const automatic = enquiryPayloadSchema.parse(payload({}, { work_email: "qa@example.com" }));
      await ingestEnquiry(db, site, automatic, { ip: null, userAgent: null });
      const entry = await findEnquiry(db, automatic.submission_id);
      expect(await getEnquiry(db, entry.id)).toMatchObject({ canRestoreTest: false, enquiry: { test: true } });
      expect(await setEnquiryTestStatus(db, { enquiryId: entry.id, isTest: false }, actor)).toBe("automatic_test");
      expect(await listAudit(db, "enquiry", entry.id)).toEqual([]);
      expect(await listAutomaticTestEnquiries(db)).toEqual([expect.objectContaining({ id: entry.id })]);
      expect(await listEnquiries(db, {})).toEqual([]);
    } finally {
      await close();
    }
  });

  it("accepts an explicit target status and rejects missing or invalid values", () => {
    const form = new FormData();
    const enquiryId = crypto.randomUUID();
    form.set("enquiryId", enquiryId);
    expect(testStatusInputFromForm(form).success).toBe(false);
    form.set("isTest", "false");
    expect(testStatusInputFromForm(form)).toMatchObject({ success: true, data: { enquiryId, isTest: false } });
    form.set("isTest", "on");
    expect(testStatusInputFromForm(form).success).toBe(false);
  });
});
