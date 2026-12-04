import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { contacts, enquiries, rateLimits } from "@/db/schema";
import { handleIngestOptions, handleIngestPost, matchOrigin } from "@/server/ingest";
import { loadDashboard } from "@/server/reporting";
import { ORIGIN, PREVIEW_PATTERN, SITE_KEY, payload, post, seedSite, testDb } from "./helpers";

let db: Db;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await testDb());
  await seedSite(db);
});
afterAll(() => close());
beforeEach(async () => {
  await db.delete(rateLimits);
});

const count = async (table: typeof enquiries | typeof contacts) => (await db.select({ n: sql<number>`count(*)::int` }).from(table))[0]!.n;

describe("POST /api/ingest/enquiries: idempotency", () => {
  it("returns 201 for a new submission and 200 with the same body on replay", async () => {
    const body = payload();
    const first = await handleIngestPost(db, post(body));
    expect(first.status).toBe(201);
    const firstJson = await first.json();
    expect(firstJson).toEqual({ submission_id: body.submission_id, contact_id: expect.any(String), duplicate: false, test: false });

    const before = await count(enquiries);
    const replay = await handleIngestPost(db, post(body));
    expect(replay.status).toBe(200);
    expect(await replay.json()).toEqual(firstJson);
    expect(await count(enquiries)).toBe(before);
  });

  it("stores one enquiry when the same submission arrives concurrently", async () => {
    const body = payload({}, { work_email: "race@acme.ae" });
    const results = await Promise.all([handleIngestPost(db, post(body)), handleIngestPost(db, post(body)), handleIngestPost(db, post(body))]);
    const statuses = results.map((r) => r.status).sort();
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.every((s) => s === 200 || s === 201)).toBe(true);
    const rows = await db.select().from(enquiries).where(eq(enquiries.submissionId, body.submission_id));
    expect(rows).toHaveLength(1);
    const [contact] = await db.select().from(contacts).where(eq(contacts.emailNormalized, "race@acme.ae"));
    expect(contact!.enquiryCount).toBe(1);
  });
});

describe("dedup: one contact per normalised work email", () => {
  it("links a repeat submission to the existing contact and reports duplicate", async () => {
    const a = await (await handleIngestPost(db, post(payload({}, { work_email: "Jane.Roe@Acme.ae" })))).json();
    const res = await handleIngestPost(db, post(payload({}, { work_email: "  jane.roe+walkthrough@ACME.AE " })));
    expect(res.status).toBe(201);
    const b = await res.json();
    expect(b.contact_id).toBe(a.contact_id);
    expect(a.duplicate).toBe(false);
    expect(b.duplicate).toBe(true);
    const [contact] = await db.select().from(contacts).where(eq(contacts.id, a.contact_id));
    expect(contact!.enquiryCount).toBe(2);
    expect(contact!.emailNormalized).toBe("jane.roe@acme.ae");
  });
});

describe("honeypot", () => {
  it("accepts a filled honeypot silently and flags the enquiry as spam", async () => {
    const body = payload({ honeypot: "http://spam.example" }, { work_email: "bot@acme.ae" });
    const res = await handleIngestPost(db, post(body));
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.submission_id).toBe(body.submission_id);
    const [row] = await db.select().from(enquiries).where(eq(enquiries.submissionId, body.submission_id));
    expect(row!.isSpam).toBe(true);
    const [contact] = await db.select().from(contacts).where(eq(contacts.id, json.contact_id));
    expect(contact!.enquiryCount).toBe(0);
  });

  it("does not overwrite a real contact's details from a spam submission", async () => {
    await handleIngestPost(db, post(payload({}, { work_email: "real@acme.ae", company: "Real Co" })));
    await handleIngestPost(db, post(payload({ honeypot: "x" }, { work_email: "real@acme.ae", company: "Spam Co" })));
    const [contact] = await db.select().from(contacts).where(eq(contacts.emailNormalized, "real@acme.ae"));
    expect(contact!.company).toBe("Real Co");
  });
});

describe("validation and site key", () => {
  it("rejects an invalid payload with 400 and field paths", async () => {
    const res = await handleIngestPost(db, post(payload({}, { city: "sharjah", work_email: "not-an-email" })));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe("invalid_payload");
    expect(json.issues.map((i: { path: string }) => i.path)).toEqual(expect.arrayContaining(["fields.city", "fields.work_email"]));
    expect(res.headers.get("access-control-allow-origin")).toBe(ORIGIN);
  });

  it("rejects malformed JSON", async () => {
    expect((await handleIngestPost(db, post("{nope"))).status).toBe(400);
  });

  it("accepts a text/plain body", async () => {
    expect((await handleIngestPost(db, post(payload(), { "Content-Type": "text/plain;charset=utf-8" }))).status).toBe(201);
  });

  it("rejects missing or unknown site keys", async () => {
    expect((await handleIngestPost(db, post(payload(), { "X-Site-Key": "" }))).status).toBe(401);
    expect((await handleIngestPost(db, post(payload(), { "X-Site-Key": "tsk_wrong" }))).status).toBe(401);
  });
});

describe("the marketing site's payload shape", () => {
  it("accepts null optional fields and null attribution, keeps the typed email, matches on the normalised one", async () => {
    const body = payload(
      {
        attribution: {
          utm_source: null, utm_medium: null, utm_campaign: null, utm_content: null, utm_term: null,
          li_fat_id: null, gclid: null, fbclid: null, msclkid: null, referrer: null, landing_url: "https://www.tuego.ai/walkthrough",
        },
        consent: { analytics: false, marketing: false },
        honeypot: null,
      },
      { work_email: "  Mixed.Case@Acme.AE ", improve: null, phone: null },
    );
    const res = await handleIngestPost(db, post(body, { Origin: "https://www.tuego.ai", Accept: "application/json" }));
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(Object.keys(json).sort()).toEqual(["contact_id", "duplicate", "submission_id", "test"]);
    expect(res.headers.get("access-control-allow-origin")).toBe("https://www.tuego.ai");
    const [row] = await db.select().from(enquiries).where(eq(enquiries.submissionId, body.submission_id));
    expect(row!.workEmail).toBe("Mixed.Case@Acme.AE");
    expect(row!.improve).toBeNull();
    const [contact] = await db.select().from(contacts).where(eq(contacts.id, json.contact_id));
    expect(contact!.emailNormalized).toBe("mixed.case@acme.ae");
  });
});

describe("CORS", () => {
  const preflight = (origin: string) =>
    new Request("http://localhost/api/ingest/enquiries", {
      method: "OPTIONS",
      headers: { Origin: origin, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type,x-site-key" },
    });

  it("answers a preflight from an allowed origin", async () => {
    const res = await handleIngestOptions(db, preflight(ORIGIN));
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    expect(res.headers.get("access-control-allow-methods")).toContain("POST");
    const allowed = res.headers.get("access-control-allow-headers")?.toLowerCase() ?? "";
    for (const h of ["content-type", "x-site-key", "accept"]) expect(allowed).toContain(h);
    expect(res.headers.get("vary")).toContain("Origin");
  });

  it("refuses a preflight from another origin", async () => {
    const res = await handleIngestOptions(db, preflight("https://evil.example"));
    expect(res.status).toBe(403);
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("refuses a POST from an origin the site does not list", async () => {
    const res = await handleIngestPost(db, post(payload(), { Origin: "https://evil.example" }));
    expect(res.status).toBe(403);
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("echoes the allowed origin on success", async () => {
    const res = await handleIngestPost(db, post(payload()));
    expect(res.headers.get("access-control-allow-origin")).toBe(ORIGIN);
  });
});

describe("rate limit per IP and site", () => {
  it("returns 429 with Retry-After once the per-minute limit is passed", async () => {
    const limit = Number(process.env.INGEST_RATE_LIMIT_PER_MINUTE ?? 10);
    const headers = { "X-Forwarded-For": "198.51.100.9" };
    for (let i = 0; i < limit; i++) expect((await handleIngestPost(db, post(payload(), headers))).status).toBe(201);
    const blocked = await handleIngestPost(db, post(payload(), headers));
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
    // A different IP is unaffected.
    expect((await handleIngestPost(db, post(payload(), { "X-Forwarded-For": "198.51.100.10" }))).status).toBe(201);
  });
});

it("uses the site key constant", () => expect(SITE_KEY).toMatch(/^tsk_/));

describe("preview origins (wildcard pattern)", () => {
  const preview = "https://tuego-marketing-page-git-h-walkthrough-abc123-info-17855782s-projects.vercel.app";

  it("matches only letters, digits and hyphens in place of *", () => {
    expect(matchOrigin([PREVIEW_PATTERN], preview)).toBe("pattern");
    expect(matchOrigin([PREVIEW_PATTERN, ORIGIN], ORIGIN)).toBe("exact");
    expect(matchOrigin([PREVIEW_PATTERN], "https://tuego-marketing-page-x.evil.com-info-17855782s-projects.vercel.app")).toBeNull();
    expect(matchOrigin([PREVIEW_PATTERN], "https://tuego-marketing-page-abc-info-17855782s-projects.vercel.app.evil.com")).toBeNull();
    expect(matchOrigin([PREVIEW_PATTERN], "https://other-project-abc-info-17855782s-projects.vercel.app")).toBeNull();
    expect(matchOrigin([PREVIEW_PATTERN], "http://tuego-marketing-page-abc-info-17855782s-projects.vercel.app")).toBeNull();
  });

  it("answers the preflight for a preview origin and refuses other vercel.app origins", async () => {
    const pre = (origin: string) =>
      handleIngestOptions(db, new Request("http://localhost/api/ingest/enquiries", { method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Method": "POST" } }));
    const ok = await pre(preview);
    expect(ok.status).toBe(204);
    expect(ok.headers.get("access-control-allow-origin")).toBe(preview);
    expect((await pre("https://someone-else.vercel.app")).status).toBe(403);
  });

  it("stores a preview submission as a test record with its origin, same reply shape, and keeps it out of reporting", async () => {
    const body = payload({}, { work_email: "preview.tester@acme.ae" });
    const res = await handleIngestPost(db, post(body, { Origin: preview, "X-Forwarded-For": "192.0.2.50" }));
    expect(res.status).toBe(201);
    expect(res.headers.get("access-control-allow-origin")).toBe(preview);
    const json = await res.json();
    expect(Object.keys(json).sort()).toEqual(["contact_id", "duplicate", "submission_id", "test"]);
    // The site is told it is a test, so it sends no advertising conversion.
    expect(json.test).toBe(true);
    const [row] = await db.select().from(enquiries).where(eq(enquiries.submissionId, body.submission_id));
    expect(row!.isTest).toBe(true);
    expect(row!.origin).toBe(preview);
    const [contact] = await db.select().from(contacts).where(eq(contacts.id, json.contact_id));
    expect(contact!.enquiryCount).toBe(0);
    // Replays return the same reply.
    const replay = await handleIngestPost(db, post(body, { Origin: preview, "X-Forwarded-For": "192.0.2.50" }));
    expect(replay.status).toBe(200);
    expect(await replay.json()).toEqual(json);
    // Production-origin submissions are not test records.
    const prod = payload({}, { work_email: "real.person@acme.ae" });
    const prodRes = await handleIngestPost(db, post(prod, { "X-Forwarded-For": "192.0.2.51" }));
    expect((await prodRes.json()).test).toBe(false);
    const [prodRow] = await db.select().from(enquiries).where(eq(enquiries.submissionId, prod.submission_id));
    expect(prodRow!.isTest).toBe(false);
    // A QA submission from the production site (reserved test domain, "QA Test" name) is a test record too.
    const qa = payload({}, { work_email: "tuego-qa-accepted@example.com", full_name: "TUEGO QA Test" });
    const qaRes = await handleIngestPost(db, post(qa, { "X-Forwarded-For": "192.0.2.52" }));
    expect(qaRes.status).toBe(201);
    expect((await qaRes.json()).test).toBe(true);
    const [qaRow] = await db.select().from(enquiries).where(eq(enquiries.submissionId, qa.submission_id));
    expect(qaRow!.isTest).toBe(true);
    // A replay reports the current flag, so a reviewer's later "Mark as test" is seen too.
    await db.update(enquiries).set({ isTest: true }).where(eq(enquiries.submissionId, prod.submission_id));
    const prodReplay = await handleIngestPost(db, post(prod, { "X-Forwarded-For": "192.0.2.51" }));
    expect((await prodReplay.json()).test).toBe(true);
    const dash = await loadDashboard(db, { from: "2026-11-20", to: "2026-11-20" });
    expect(dash.allEnquiries).toBe((await db.select().from(enquiries).where(sql`${enquiries.isSpam} = false and ${enquiries.isTest} = false and ${enquiries.submittedAt}::date = '2026-11-20'`)).length);
  });
});
