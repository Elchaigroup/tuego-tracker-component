import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { formatRequest } from "@tuego/core";
import type { Db } from "@/db/client";
import * as schema from "@/db/schema";
import { contacts, enquiries, rateLimits } from "@/db/schema";
import { handleIngestPost } from "@/server/ingest";
import { toApiEnquiry } from "@/server/team-api";
import { BUILT_IN_BRANDS } from "@/lib/brands";
import { seedSite, testBrandDb, testDb } from "./helpers";

// NFC's forms service passes each form on server to server (no Origin header) with NFC's site key.
const NFC_SITE_KEY = "tsk_nfc_test_key";
let tuego: Db;
let nfc: Db;
const closers: (() => Promise<void>)[] = [];

beforeAll(async () => {
  const a = await testDb();
  tuego = a.db;
  closers.push(a.close);
  await seedSite(tuego);
  const b = await testBrandDb("nfc");
  nfc = b.db;
  closers.push(b.close);
  await nfc.insert(schema.sites).values({ slug: "nfcars.ai", name: "NFC website", siteKey: NFC_SITE_KEY, allowedOrigins: ["https://nfcars.ai"] });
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

  it("stores a buyer request with no name or company, on the buyer's email", async () => {
    const body = envelope("buyer_request", {
      work_email: "buyer@gmail.com",
      make_and_model: "Mercedes G 63",
      model_year_from: 2021,
      model_year_to: null,
      maximum_mileage_km: 40000,
      spec_region: "GCC",
      budget_amount: 650000,
      budget_currency: "AED",
      delivery_country: "SA",
    });
    const res = await handleIngestPost(nfc, fromService(body));
    expect(res.status).toBe(201);
    const { contact_id } = await res.json();
    const [row] = await nfc.select().from(enquiries).where(eq(enquiries.submissionId, body.submission_id));
    expect(row).toMatchObject({ form: "buyer_request", fullName: "", company: "" });
    expect(formatRequest(row!.details!)).toBe("Mercedes G 63 · 2021 · ≤ 40,000 km · GCC · AED 650,000 · → SA");
    const [contact] = await nfc.select().from(contacts).where(eq(contacts.id, contact_id));
    expect(contact).toMatchObject({ emailNormalized: "buyer@gmail.com", enquiryCount: 1 });
  });

  it("refuses a form missing what it must have", async () => {
    const noCar = await handleIngestPost(nfc, fromService(envelope("buyer_request", { work_email: "buyer@gmail.com" })));
    expect(noCar.status).toBe(400);
    const noDealer = await handleIngestPost(nfc, fromService(envelope("pilot_application", { work_email: "a@b.ae", cars_in_stock: -1, company: "X" })));
    expect(noDealer.status).toBe(400);
  });
});
