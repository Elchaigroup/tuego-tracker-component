import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { formatRequest } from "@tuego/core";
import type { Db } from "@/db/client";
import * as schema from "@/db/schema";
import { contacts, enquiries, rateLimits, reportingRecords } from "@/db/schema";
import { handleIngestPost } from "@/server/ingest";
import { toApiEnquiry } from "@/server/team-api";
import { BUILT_IN_BRANDS } from "@/lib/brands";
import { seedSite, storeBuyerEnquiry, testBrandDb, testDb } from "./helpers";

// NFC's forms service passes each form on server to server (no Origin header) with NFC's site key.
const NFC_SITE_KEY = "tsk_nfc_test_key";
let tuego: Db;
let nfc: Db;
let nfcSite: { id: string; slug: string };
const closers: (() => Promise<void>)[] = [];

beforeAll(async () => {
  const a = await testDb();
  tuego = a.db;
  closers.push(a.close);
  await seedSite(tuego);
  const b = await testBrandDb("nfc");
  nfc = b.db;
  closers.push(b.close);
  const [site] = await nfc.insert(schema.sites).values({ slug: "nfcars.ai", name: "NFC website", siteKey: NFC_SITE_KEY, allowedOrigins: ["https://nfcars.ai"] }).returning();
  nfcSite = site!;
});
afterAll(async () => {
  for (const close of closers) await close();
});
beforeEach(async () => {
  await nfc.delete(rateLimits);
});

const fromService = (body: unknown) =>
  new Request("http://localhost/api/ingest/enquiries", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Site-Key": NFC_SITE_KEY, "X-Forwarded-For": "10.0.0.5" },
    body: JSON.stringify(body),
  });

const envelope = (form: string, fields: Record<string, unknown>) => ({
  submission_id: crypto.randomUUID(),
  submitted_at: "2026-12-11T09:00:00.000Z",
  site: "nfcars.ai",
  form,
  fields,
  attribution: { utm_source: "meta", utm_campaign: "nfc_dealers_dec", utm_content: "reel_a" },
  consent: { analytics: false, marketing: true },
});

describe("NFC website forms", () => {
  it("stores a dealer application in NFC's schema, matched by its ad tags", async () => {
    const body = envelope("pilot_application", { work_email: "Sales@Prestige-Motors.ae", company: "Prestige Motors", licence_emirate: "dubai", cars_in_stock: 120, test_car: "Porsche 911" });
    const res = await handleIngestPost([tuego, nfc], fromService(body));
    expect(res.status).toBe(201);
    const [row] = await nfc.select().from(enquiries).where(eq(enquiries.submissionId, body.submission_id));
    expect(row).toMatchObject({ form: "pilot_application", fullName: "", company: "Prestige Motors", role: null, workflow: null, utmCampaign: "nfc_dealers_dec", utmContent: "reel_a", isTest: false });
    expect(row!.details).toEqual({ kind: "pilot_application", licence_emirate: "dubai", cars_in_stock: 120, test_car: "Porsche 911" });
    expect(formatRequest(row!.details!)).toBe("dubai · 120 cars · Porsche 911");
    expect(await tuego.select().from(enquiries).where(eq(enquiries.submissionId, body.submission_id))).toHaveLength(0);

    const api = toApiEnquiry(row!, [], BUILT_IN_BRANDS.find((b) => b.id === "nfc")!);
    expect(api.enquiry).toMatchObject({ form: "pilot_application", topic_label: "Dealer application", request: "dubai · 120 cars · Porsche 911", utm_campaign: "nfc_dealers_dec" });

    // The service retries until it hears back, so a replay stores nothing new.
    expect((await handleIngestPost([tuego, nfc], fromService(body))).status).toBe(200);
  });

  it("keeps showing a buyer request stored as a full enquiry before those were refused", async () => {
    const { enquiry } = await storeBuyerEnquiry(nfc, nfcSite, {
      details: {
        kind: "buyer_request", make_and_model: "Mercedes G 63", model_year_from: 2021, model_year_to: null, maximum_mileage_km: 40000,
        spec_region: "GCC", budget_amount: 650000, budget_currency: "AED", delivery_country: "SA",
      },
    });
    const [row] = await nfc.select().from(enquiries).where(eq(enquiries.id, enquiry.id));
    expect(row).toMatchObject({ form: "buyer_request", fullName: "", company: "" });
    expect(formatRequest(row!.details!)).toBe("Mercedes G 63 · 2021 · ≤ 40,000 km · GCC · AED 650,000 · → SA");
    const api = toApiEnquiry(row!, [], BUILT_IN_BRANDS.find((b) => b.id === "nfc")!);
    expect(api.enquiry).toMatchObject({ form: "buyer_request", topic_label: "Buyer request", request: "Mercedes G 63 · 2021 · ≤ 40,000 km · GCC · AED 650,000 · → SA" });
  });

  const buyerRequest = (marketing: boolean) => ({
    ...envelope("buyer_request", {
      full_name: "Synthetic Buyer",
      work_email: "synthetic.buyer@nfc-test.ae",
      phone: "+971500000000",
      make_and_model: "Synthetic Car 1",
      budget_amount: 100000,
      budget_currency: "AED",
    }),
    consent: { analytics: false, marketing },
  });
  const everything = async () => {
    const out = [];
    for (const db of [tuego, nfc]) {
      out.push(await db.select().from(enquiries), await db.select().from(contacts), await db.select().from(reportingRecords));
    }
    return out;
  };

  it.each([
    ["with marketing consent", true],
    ["without marketing consent", false],
  ])("refuses a full buyer request %s with 400, storing nothing and creating no contact", async (_, marketing) => {
    const before = await everything();
    const res = await handleIngestPost([tuego, nfc], fromService(buyerRequest(marketing)));
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: "invalid_payload", issues: [{ path: "form" }] });
    expect(await everything()).toEqual(before);
  });

  it("refuses a full buyer request that replays an id already stored, and leaves the stored row as it was", async () => {
    const { enquiry, contact } = await storeBuyerEnquiry(nfc, nfcSite);
    const before = await everything();
    for (const marketing of [true, false]) {
      const res = await handleIngestPost([tuego, nfc], fromService({ ...buyerRequest(marketing), submission_id: enquiry.submissionId }));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe("invalid_payload");
    }
    expect(await everything()).toEqual(before);
    expect(await nfc.select().from(enquiries).where(eq(enquiries.id, enquiry.id))).toEqual([enquiry]);
    expect(await nfc.select().from(contacts).where(eq(contacts.id, contact.id))).toEqual([contact]);
  });

  it("refuses a form missing what it must have", async () => {
    const noDealer = await handleIngestPost(nfc, fromService(envelope("pilot_application", { work_email: "a@b.ae", cars_in_stock: -1, company: "X" })));
    expect(noDealer.status).toBe(400);
  });
});
