import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { contacts, enquiries, rateLimits } from "@/db/schema";
import { handleIngestPost } from "@/server/ingest";
import { listEnquiries, toEnquiry } from "@/server/enquiries";
import { loadReportData } from "@/server/report-data";
import { toApiEnquiry } from "@/server/team-api";
import { BUILT_IN_BRANDS } from "@/lib/brands";
import { CAV_ORIGIN, CAV_SITE_KEY, gpuPayload, payload, post, seedCavSite, seedSite, testBrandDb, testDb } from "./helpers";

// Center AI Vision's site posts GPU capacity requests with its own site key; they land in the `cav` schema.
let tuego: Db;
let cav: Db;
const closers: (() => Promise<void>)[] = [];

beforeAll(async () => {
  const a = await testDb();
  tuego = a.db;
  closers.push(a.close);
  await seedSite(tuego);
  const b = await testBrandDb("cav");
  cav = b.db;
  closers.push(b.close);
  await seedCavSite(cav);
});
afterAll(async () => {
  for (const close of closers) await close();
});
beforeEach(async () => {
  await tuego.delete(rateLimits);
  await cav.delete(rateLimits);
});

const cavPost = (body: unknown, headers: Record<string, string> = {}) => post(body, { "X-Site-Key": CAV_SITE_KEY, Origin: CAV_ORIGIN, ...headers });

describe("gpu_capacity enquiries (Center AI Vision)", () => {
  it("stores the request in the brand's schema with details and no TUEGO fields", async () => {
    const body = gpuPayload();
    const res = await handleIngestPost([tuego, cav], cavPost(body));
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json).toEqual({ submission_id: body.submission_id, contact_id: expect.any(String), duplicate: false, test: false });
    expect(res.headers.get("access-control-allow-origin")).toBe(CAV_ORIGIN);

    const [row] = await cav.select().from(enquiries).where(eq(enquiries.submissionId, body.submission_id));
    expect(row).toMatchObject({
      form: "gpu_capacity",
      fullName: "Omar Nasser",
      company: "Khalifa University",
      role: null,
      city: null,
      companySize: null,
      workflow: null,
      improve: null,
      phone: null,
      utmCampaign: "cav_gpu_capacity",
      isSpam: false,
      isTest: false,
    });
    expect(row!.details).toEqual({ org_type: "university", gpu: "H200", gpu_count: 100, duration: "1–3 months", start: "2027-01", notes: "Fine-tuning a 70B model" });
    // Nothing went to TUEGO's schema.
    expect(await tuego.select().from(enquiries).where(eq(enquiries.submissionId, body.submission_id))).toHaveLength(0);

    const [contact] = await cav.select().from(contacts).where(eq(contacts.id, json.contact_id));
    expect(contact).toMatchObject({ emailNormalized: "omar.nasser@uni.ac.ae", role: "", enquiryCount: 1 });

    // Replay by submission_id.
    const replay = await handleIngestPost([tuego, cav], cavPost(body));
    expect(replay.status).toBe(200);
    expect(await replay.json()).toEqual(json);
  });

  it("matches the contact on the normalised email, flags the repeat and keeps a known role", async () => {
    const first = await (await handleIngestPost(cav, cavPost(gpuPayload({}, { work_email: "Sara.Ali@Lab.ae", role: "Head of AI" })))).json();
    const res = await handleIngestPost(cav, cavPost(gpuPayload({}, { work_email: " sara.ali+gpu@LAB.AE ", start: null, notes: "" })));
    const second = await res.json();
    expect(second.contact_id).toBe(first.contact_id);
    expect(second.duplicate).toBe(true);
    const [contact] = await cav.select().from(contacts).where(eq(contacts.id, first.contact_id));
    expect(contact).toMatchObject({ enquiryCount: 2, role: "Head of AI" });
    const [row] = await cav.select().from(enquiries).where(eq(enquiries.submissionId, second.submission_id));
    expect(row!.details).toMatchObject({ start: null, notes: null });
  });

  it("flags honeypot spam and QA tests the same way as walkthroughs", async () => {
    const spam = gpuPayload({ honeypot: "http://spam.example" }, { work_email: "bot@lab.ae" });
    expect((await handleIngestPost(cav, cavPost(spam))).status).toBe(201);
    const qa = await (await handleIngestPost(cav, cavPost(gpuPayload({}, { work_email: "cav-qa@example.com", full_name: "CAV QA Test" })))).json();
    expect(qa.test).toBe(true);
    const [s] = await cav.select().from(enquiries).where(eq(enquiries.submissionId, spam.submission_id));
    expect(s!.isSpam).toBe(true);
  });

  it("rejects a request without gpu_count or with a bad org_type", async () => {
    const res = await handleIngestPost(cav, cavPost(gpuPayload({}, { gpu_count: undefined, org_type: "government" })));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe("invalid_payload");
    expect(json.issues.map((i: { path: string }) => i.path)).toEqual(expect.arrayContaining(["fields.gpu_count", "fields.org_type"]));
  });

  it("still stores TUEGO walkthroughs with their fields and no details", async () => {
    const body = payload();
    expect((await handleIngestPost([tuego, cav], post(body))).status).toBe(201);
    const [row] = await tuego.select().from(enquiries).where(eq(enquiries.submissionId, body.submission_id));
    expect(row).toMatchObject({ form: "walkthrough", role: "COO", city: "dubai", companySize: "51-200", workflow: "operations", details: null });
  });

  it("shows the request in the list, the detail, the team API and the report breakdowns", async () => {
    const list = await listEnquiries(cav, {});
    const item = list.find((e) => e.company === "Khalifa University")!;
    expect(item.details).toMatchObject({ gpu: "H200", gpu_count: 100 });
    expect(item.city).toBeNull();
    // Filters on TUEGO fields never match a GPU request.
    expect(await listEnquiries(cav, { city: "dubai" })).toHaveLength(0);

    const [row] = await cav.select().from(enquiries).where(eq(enquiries.fullName, "Omar Nasser")).limit(1);
    expect(toEnquiry(row!).details).toMatchObject({ org_type: "university" });

    const api = toApiEnquiry(row!, [{ topic: "default", subject: "{brand}: {request}", body: "Hi {first_name}, {topic}.", updatedBy: null, updatedAt: "" }], BUILT_IN_BRANDS[1]!);
    expect(api.enquiry).toMatchObject({ topic: "gpu_capacity", topic_label: "GPU capacity request", form: "gpu_capacity", request: "100 × H200 · 1–3 months · from 2027-01", message: "Fine-tuning a 70B model" });
    expect(api.client).toMatchObject({ role: null, city: null, company_size: null });
    expect(api.reply).toMatchObject({ subject: "Center AI Vision: 100 × H200 · 1–3 months · from 2027-01", body: "Hi Omar, GPU capacity request.", template: "default" });

    const report = await loadReportData(cav, { from: "2026-11-21", to: "2026-11-21" });
    expect(report.breakdowns.city).toEqual([]);
    expect(report.breakdowns.workflow).toEqual([]);
    expect(report.breakdowns.orgType.map((r) => r.key)).toContain("university");
    expect(report.breakdowns.gpu.find((r) => r.key === "H200")?.enquiries).toBeGreaterThan(0);
    expect(report.breakdowns.duration.map((r) => r.key)).toContain("1–3 months");
  });
});
