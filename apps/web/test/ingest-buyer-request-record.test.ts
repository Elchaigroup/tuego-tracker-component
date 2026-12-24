import ExcelJS from "exceljs";
import { Readable } from "node:stream";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { englishT } from "@tuego/ui";
import type { Db } from "@/db/client";
import { adCampaigns, adInsightsDaily, apiKeys, contacts, enquiries, rateLimits, reportingRecords, sites } from "@/db/schema";
import { BUILT_IN_BRANDS } from "@/lib/brands";
import { countEnquiries, listEnquiries } from "@/server/enquiries";
import { handleIngestPost } from "@/server/ingest";
import { loadReportData } from "@/server/report-data";
import { buildWorkbook } from "@/server/report-xlsx";
import { loadDailySeries, loadDashboard } from "@/server/reporting";
import { findForApi, listForApi } from "@/server/team-api";
import { testBrandDb } from "./helpers";

// NFC's minimum buyer-request record (`buyer_request_count`). Synthetic values only.
const NFC_SITE_KEY = "tsk_nfc_record_test_key";
const OTHER_SITE_KEY = "tsk_nfc_other_site_key";
const DAY = "2026-12-20";
const RANGE = { from: DAY, to: DAY };
let nfc: Db;
let close: () => Promise<void>;
let siteId: string;

beforeAll(async () => {
  const b = await testBrandDb("nfc");
  nfc = b.db;
  close = b.close;
  const [site] = await nfc
    .insert(sites)
    .values({ slug: "nfcars.ai", name: "NFC website", siteKey: NFC_SITE_KEY, allowedOrigins: ["https://nfcars.ai"] })
    .returning();
  siteId = site!.id;
  await nfc.insert(sites).values({ slug: "other.example", name: "Other site", siteKey: OTHER_SITE_KEY, allowedOrigins: [] });
});
afterAll(async () => {
  await close();
});
beforeEach(async () => {
  await nfc.delete(rateLimits);
  await nfc.delete(reportingRecords);
  await nfc.delete(enquiries);
  await nfc.delete(contacts);
});

type Body = Record<string, unknown>;

const record = (over: Body = {}, attribution: Body = {}): Body => ({
  submission_id: crypto.randomUUID(),
  submitted_at: "2026-12-20T09:00:00Z",
  site: "nfcars.ai",
  form: "buyer_request_count",
  page_language: "en",
  status: "waiting",
  attribution: { utm_source: "meta", utm_medium: "paid_social", utm_campaign: "nfc_buyers_dec", utm_content: "reel_a", ...attribution },
  is_test: false,
  ...over,
});

const send = (body: unknown, headers: Record<string, string> = { "X-Site-Key": NFC_SITE_KEY }) =>
  handleIngestPost(
    nfc,
    new Request("http://localhost/api/ingest/enquiries", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Forwarded-For": "10.0.0.5", ...headers },
      body: JSON.stringify(body),
    }),
  );

const stored = () => nfc.select().from(reportingRecords);
const countRows = async () => (await stored()).length;

describe("buyer_request_count: storing", () => {
  it("stores a new record with exactly the sent values and answers 201", async () => {
    const body = record({ page_language: "ar" });
    const res = await send(body);
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ submission_id: body.submission_id, status: "waiting", test: false });
    const [row] = await stored();
    expect(row).toMatchObject({
      siteId,
      submissionId: body.submission_id,
      form: "buyer_request_count",
      pageLanguage: "ar",
      status: "waiting",
      utmSource: "meta",
      utmMedium: "paid_social",
      utmCampaign: "nfc_buyers_dec",
      utmContent: "reel_a",
      isTest: false,
    });
    expect(Date.parse(row!.submittedAt.replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00"))).toBe(Date.parse("2026-12-20T09:00:00Z"));
    // No contact and no enquiry.
    expect(await nfc.select().from(contacts)).toHaveLength(0);
    expect(await nfc.select().from(enquiries)).toHaveLength(0);
  });

  it("answers 200 with the stored values to a replay and stores nothing new", async () => {
    const body = record();
    expect((await send(body)).status).toBe(201);
    const replay = await send(body);
    expect(replay.status).toBe(200);
    expect(await replay.json()).toEqual({ submission_id: body.submission_id, status: "waiting", test: false });
    // The same instant written with another offset is the same date.
    expect((await send({ ...body, submitted_at: "2026-12-20T13:00:00+04:00" })).status).toBe(200);
    expect(await countRows()).toBe(1);
  });

  it("keeps the record once per site: another site's key with the same id gets its own record", async () => {
    const body = record();
    expect((await send(body)).status).toBe(201);
    expect((await send(body, { "X-Site-Key": OTHER_SITE_KEY })).status).toBe(201);
    expect(await countRows()).toBe(2);
  });

  it("stores the test flag as sent, true and false", async () => {
    const test = record({ is_test: true });
    const real = record({ is_test: false });
    const a = await send(test);
    expect(a.status).toBe(201);
    expect((await a.json()).test).toBe(true);
    const b = await send(real);
    expect((await b.json()).test).toBe(false);
    const rows = await stored();
    expect(rows.find((r) => r.submissionId === test.submission_id)!.isTest).toBe(true);
    expect(rows.find((r) => r.submissionId === real.submission_id)!.isTest).toBe(false);
  });

  it("stores no UTMs when none came, and an empty tag as none", async () => {
    const body = { ...record(), attribution: {} };
    expect((await send(body)).status).toBe(201);
    const blank = record({}, { utm_source: "", utm_medium: null, utm_campaign: "  ", utm_content: undefined });
    expect((await send(blank)).status).toBe(201);
    for (const row of await stored()) {
      expect([row.utmSource, row.utmMedium, row.utmCampaign, row.utmContent]).toEqual([null, null, null, null]);
    }
  });

  it("accepts a UTM of exactly 200 characters", async () => {
    expect((await send(record({}, { utm_content: "a".repeat(200) }))).status).toBe(201);
  });
});

describe("buyer_request_count: a later delivery of the same request", () => {
  it("updates status (and updated_at) alone, and answers 200", async () => {
    const body = record();
    expect((await send(body)).status).toBe(201);
    const [before] = await stored();
    await new Promise((r) => setTimeout(r, 5));
    const res = await send({ ...body, status: "approved" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ submission_id: body.submission_id, status: "approved", test: false });
    const [after] = await stored();
    expect(after!.status).toBe("approved");
    expect(after!.createdAt).toBe(before!.createdAt);
    expect(after!.updatedAt).not.toBe(before!.updatedAt);
    expect(await countRows()).toBe(1);
  });

  it("moves between decisions, but an older 'waiting' after a decision changes nothing", async () => {
    const body = record();
    await send(body);
    await send({ ...body, status: "rejected" });
    const stale = await send({ ...body, status: "waiting" });
    expect(stale.status).toBe(200);
    expect((await stale.json()).status).toBe("rejected");
    expect((await stored())[0]!.status).toBe("rejected");
    const changed = await send({ ...body, status: "approved" });
    expect(changed.status).toBe(200);
    expect((await stored())[0]!.status).toBe("approved");
  });

  it.each([
    ["submitted_at", { submitted_at: "2026-12-20T10:00:00Z" }, {}],
    ["page_language", { page_language: "it" }, {}],
    ["is_test", { is_test: true }, {}],
    ["attribution.utm_source", {}, { utm_source: "tiktok" }],
    ["attribution.utm_medium", {}, { utm_medium: "cpc" }],
    ["attribution.utm_campaign", {}, { utm_campaign: "other_campaign" }],
    ["attribution.utm_content", {}, { utm_content: null }],
  ])("refuses a change to %s with 409 and changes nothing, not even the status", async (field, over, attribution) => {
    const body = record();
    await send(body);
    const [before] = await stored();
    const res = await send({ ...record({ ...over, status: "approved" }, attribution), submission_id: body.submission_id });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "immutable_field_changed", fields: [field] });
    expect(await stored()).toEqual([before]);
  });
});

describe("buyer_request_count: refused requests store nothing", () => {
  it("answers 401 to a missing or a wrong site key", async () => {
    const missing = await send(record(), {});
    expect(missing.status).toBe(401);
    expect(await missing.json()).toEqual({ error: "missing_site_key" });
    const wrong = await send(record(), { "X-Site-Key": "tsk_not_a_key" });
    expect(wrong.status).toBe(401);
    expect(await wrong.json()).toEqual({ error: "unknown_site_key" });
    expect(await countRows()).toBe(0);
  });

  it("is rate limited like every form", async () => {
    let last = 0;
    for (let i = 0; i < 11; i++) last = (await send(record())).status;
    expect(last).toBe(429);
    expect(await countRows()).toBe(10);
  });

  const personal: [string, unknown][] = [
    ["work_email", "buyer@example.com"],
    ["email", "buyer@example.com"],
    ["full_name", "Synthetic Buyer"],
    ["phone", "+971500000000"],
    ["company", "Synthetic Co"],
    ["make_and_model", "Synthetic Car 1"],
    ["message", "Please call me"],
    ["notes", "free text"],
    ["fields", { work_email: "buyer@example.com", make_and_model: "Synthetic Car 1" }],
    ["consent", { analytics: false, marketing: false }],
    ["honeypot", ""],
    ["budget_amount", 100000],
    ["delivery_country", "AE"],
    ["ip", "203.0.113.9"],
  ];
  it.each(personal)("refuses an extra top-level key %s with 400", async (key, value) => {
    const res = await send(record({ [key]: value }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("invalid_payload");
    expect(JSON.stringify(body.issues)).toContain(key);
    expect(await countRows()).toBe(0);
    expect(await nfc.select().from(contacts)).toHaveLength(0);
    expect(await nfc.select().from(enquiries)).toHaveLength(0);
  });

  it.each(["utm_term", "gclid", "fbclid", "msclkid", "ttclid", "referrer", "landing_url", "email"])(
    "refuses an extra attribution key %s with 400",
    async (key) => {
      const res = await send(record({}, { [key]: "x" }));
      expect(res.status).toBe(400);
      expect(await countRows()).toBe(0);
    },
  );

  const invalid: [string, Body, Body][] = [
    ["a page language outside en, ar, it", { page_language: "de" }, {}],
    ["an upper-case page language", { page_language: "EN" }, {}],
    ["a status outside the platform's states", { status: "follow_up" }, {}],
    ["the tracker's own qualification status", { status: "qualified" }, {}],
    ["a wrong form value", { form: "buyer_requests_count" }, {}],
    ["a UTM over 200 characters", {}, { utm_campaign: "a".repeat(201) }],
    ["a UTM with an email address", {}, { utm_source: "buyer@example.com" }],
    ["a UTM with a space", {}, { utm_campaign: "two words" }],
    ["a UTM with a formula sign", {}, { utm_content: "=1+1" }],
    ["a UTM that is a number", {}, { utm_content: 12 }],
    ["a bad UUID", { submission_id: "not-a-uuid" }, {}],
    ["no submission_id", { submission_id: undefined }, {}],
    ["an impossible date", { submitted_at: "2026-13-40T09:00:00Z" }, {}],
    ["a date without a time", { submitted_at: "2026-12-20" }, {}],
    ["a date in words", { submitted_at: "yesterday" }, {}],
    ["no status", { status: undefined }, {}],
    ["no page language", { page_language: undefined }, {}],
    ["no test flag", { is_test: undefined }, {}],
    ["a test flag as text", { is_test: "false" }, {}],
    ["no attribution", { attribution: undefined }, {}],
    ["an empty site", { site: "" }, {}],
  ];
  it.each(invalid)("refuses %s with 400", async (_, over, attribution) => {
    const res = await send(record(over, attribution));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("invalid_payload");
    expect(await countRows()).toBe(0);
  });
});

describe("buyer_request_count: kept out of enquiries, contacts and the team API", () => {
  it("is not in the enquiry list, the contact counts, a later enquiry's repeat flag, or /api/v1", async () => {
    const body = record();
    await send(body);
    const recordId = (await stored())[0]!.id;
    // A real enquiry from the same campaign, after the record.
    const enquiry = await send({
      submission_id: crypto.randomUUID(),
      submitted_at: "2026-12-20T10:00:00Z",
      site: "nfcars.ai",
      form: "buyer_request",
      fields: { work_email: "synthetic.buyer@nfc-test.ae", make_and_model: "Synthetic Car 1" },
      attribution: { utm_campaign: "nfc_buyers_dec" },
      consent: { analytics: false, marketing: false },
    });
    expect(enquiry.status).toBe(201);
    expect((await enquiry.json()).duplicate).toBe(false);

    const filters = {};
    const list = await listEnquiries(nfc, filters);
    expect(list).toHaveLength(1);
    expect(list.map((e) => e.id)).not.toContain(recordId);
    expect(await countEnquiries(nfc, filters)).toBe(1);
    const [contact] = await nfc.select().from(contacts);
    expect(contact!.enquiryCount).toBe(1);
    expect(await nfc.select().from(contacts)).toHaveLength(1);

    const [key] = await nfc.insert(apiKeys).values({ name: "synthetic mail team", keyHash: "synthetic-hash", keyPrefix: "tk_synth", createdBy: "test" }).returning();
    const caller = { db: nfc, brand: BUILT_IN_BRANDS.find((b) => b.id === "nfc")!, key: key! };
    const api = await listForApi(caller, { status: "all", limit: 100 });
    expect(api.data).toHaveLength(1);
    expect(JSON.stringify(api.data)).not.toContain(String(body.submission_id));
    expect(await findForApi(caller, recordId)).toBeNull();
  });
});

describe("buyer_request_count: reports", () => {
  const seedCampaign = async () => {
    await nfc.delete(adInsightsDaily);
    await nfc.delete(adCampaigns);
    await nfc.insert(adCampaigns).values({ platform: "meta", id: "synthetic-campaign", name: "NFC buyers (synthetic)", utmCampaign: "nfc_buyers_dec" });
    await nfc.insert(adInsightsDaily).values({
      platform: "meta", date: DAY, campaignId: "synthetic-campaign", creativeId: "", spend: 100, currency: "AED", impressions: 1000, clicks: 50, conversions: 0,
    });
  };
  const fullEnquiry = (over: Body = {}) => ({
    submission_id: crypto.randomUUID(),
    submitted_at: "2026-12-20T08:00:00Z",
    site: "nfcars.ai",
    form: "buyer_request",
    fields: { work_email: "synthetic.buyer@nfc-test.ae", make_and_model: "Synthetic Car 1" },
    attribution: { utm_source: "meta", utm_medium: "paid_social", utm_campaign: "nfc_buyers_dec", utm_content: "reel_a" },
    consent: { analytics: false, marketing: false },
    ...over,
  });

  it("counts records as enquiries per day, campaign and UTM, never as contacts, and leaves test records out", async () => {
    await seedCampaign();
    await send(record());
    await send(record({ submitted_at: "2026-12-20T15:00:00Z" }, { utm_source: "tiktok", utm_campaign: "unknown_campaign" }));
    await send(record({ is_test: true }));
    await send(record({ submitted_at: "2026-12-22T09:00:00Z" })); // outside the range
    expect((await send(fullEnquiry())).status).toBe(201);

    const d = await loadDashboard(nfc, RANGE, { brand: "nfc" });
    expect(d.allEnquiries).toBe(3);
    expect(d.buyerRequests).toEqual({ total: 3, withContact: 1, contactWithheld: 2 });
    expect(d.report.totals.enquiries).toBe(2);
    expect(d.report.totals.contactWithheld).toBe(1);
    expect(d.report.totals.uniqueContacts).toBe(1);
    expect(d.report.totals.qualifiedContacts).toBe(0);
    expect(d.report.campaigns[0]!.enquiries).toBe(2);
    expect(d.report.unattributed).toMatchObject({ enquiries: 1, contactWithheld: 1, uniqueContacts: 0 });

    const daily = await loadDailySeries(nfc, { from: DAY, to: "2026-12-22" }, "nfc");
    expect(daily.enquiries).toEqual([3, 0, 1]);

    const r = await loadReportData(nfc, RANGE, "nfc");
    expect(r.all).toMatchObject({ enquiries: 3, uniqueContacts: 1, qualifiedContacts: 0, repeatContacts: 0 });
    expect(r.buyerRequests).toEqual({ total: 3, withContact: 1, contactWithheld: 2 });
    expect(r.breakdowns.source).toEqual(expect.arrayContaining([
      { key: "meta", enquiries: 2, uniqueContacts: 1, qualifiedContacts: 0 },
      { key: "tiktok", enquiries: 1, uniqueContacts: 0, qualifiedContacts: 0 },
    ]));
    // A record has no review, so it is in no review breakdown.
    expect(r.breakdowns.status).toEqual([{ key: "new", enquiries: 1, uniqueContacts: 1, qualifiedContacts: 0 }]);
    expect(r.breakdowns.decisionRole.reduce((n, b) => n + b.enquiries, 0)).toBe(1);
  });

  it("counts a request once when it also arrived as a full enquiry", async () => {
    const id = crypto.randomUUID();
    expect((await send(fullEnquiry({ submission_id: id }))).status).toBe(201);
    expect((await send(record({ submission_id: id }))).status).toBe(201);
    const d = await loadDashboard(nfc, RANGE, { brand: "nfc" });
    expect(d.allEnquiries).toBe(1);
    expect(d.buyerRequests).toEqual({ total: 1, withContact: 1, contactWithheld: 0 });
    expect((await loadDailySeries(nfc, RANGE, "nfc")).enquiries).toEqual([1]);
  });

  it("shows no buyer-request split when there were none", async () => {
    const d = await loadDashboard(nfc, RANGE, { brand: "nfc" });
    expect(d.buyerRequests).toBeNull();
  });

  it("writes the split to the Excel summary and keeps formula-like UTMs from records as Text cells", async () => {
    await seedCampaign();
    // "-2" passes the ingest rule; "=HYPERLINK(...)" cannot, so it is written straight to the table to prove the
    // export protects whatever the table holds.
    await send(record({}, { utm_source: "-2" }));
    await nfc.insert(reportingRecords).values({
      siteId, submissionId: crypto.randomUUID(), form: "buyer_request_count", submittedAt: "2026-12-20T11:00:00Z",
      pageLanguage: "en", status: "waiting", utmSource: "=HYPERLINK(\"https://example.com\",\"x\")", isTest: false,
    });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.read(Readable.from([await buildWorkbook(await loadReportData(nfc, RANGE, "nfc"), englishT, "en", "NFC")]));

    const summary = wb.getWorksheet("Summary")!;
    const rows: Record<string, unknown> = {};
    summary.eachRow((row) => { rows[String(row.getCell(1).value)] = row.getCell(2).value; });
    expect(rows["Buyer requests"]).toBe(2);
    expect(rows["Buyer requests with contact"]).toBe(0);
    expect(rows["Buyer requests, contact withheld"]).toBe(2);

    const quality = wb.getWorksheet("Enquiry quality")!;
    const cells: ExcelJS.Cell[] = [];
    quality.eachRow((row) => row.eachCell((c) => { if (typeof c.value === "string") cells.push(c); }));
    for (const text of ["-2", "=hyperlink(\"https://example.com\",\"x\")"]) {
      const c = cells.find((x) => x.value === text);
      expect(c, text).toBeDefined();
      expect(c!.type).toBe(ExcelJS.ValueType.String);
      expect(c!.numFmt).toBe("@");
    }
  });
});

describe("reporting_records: schema", () => {
  it("has exactly the agreed columns and none for contact details or free text", async () => {
    const result = await nfc.execute(sql`
      select column_name from information_schema.columns
      where table_name = 'reporting_records' and table_schema = 'nfc' order by ordinal_position`);
    const rows = (Array.isArray(result) ? result : (result as unknown as { rows: { column_name: string }[] }).rows) as { column_name: string }[];
    const columns = rows.map((r) => r.column_name);
    expect(columns).toEqual([
      "id", "site_id", "submission_id", "form", "submitted_at", "page_language", "status",
      "utm_source", "utm_medium", "utm_campaign", "utm_content", "is_test", "created_at", "updated_at",
    ]);
    for (const c of columns) expect(c).not.toMatch(/mail|name|phone|company|contact|message|note|text|make|model|budget|consent|ip|agent|origin|referrer|url|detail/);
    expect(Object.keys(reportingRecords)).not.toContain("contactId");
  });

  it("refuses a value outside the closed lists even when written directly", async () => {
    const base = { siteId, submissionId: crypto.randomUUID(), form: "buyer_request_count" as const, submittedAt: "2026-12-20T11:00:00Z", isTest: false };
    await expect(nfc.insert(reportingRecords).values({ ...base, pageLanguage: "en", status: "waiting", utmSource: "a".repeat(201) })).rejects.toThrow();
    await expect(nfc.execute(sql`insert into reporting_records (site_id, submission_id, form, submitted_at, page_language, status, is_test)
      values (${siteId}, ${crypto.randomUUID()}, 'buyer_request_count', now(), 'de', 'waiting', false)`)).rejects.toThrow();
    await expect(nfc.execute(sql`insert into reporting_records (site_id, submission_id, form, submitted_at, page_language, status, is_test)
      values (${siteId}, ${crypto.randomUUID()}, 'buyer_request_count', now(), 'en', 'qualified', false)`)).rejects.toThrow();
    await expect(nfc.execute(sql`insert into reporting_records (site_id, submission_id, form, submitted_at, page_language, status, is_test)
      values (${siteId}, ${crypto.randomUUID()}, 'buyer_request', now(), 'en', 'waiting', false)`)).rejects.toThrow();
  });
});
