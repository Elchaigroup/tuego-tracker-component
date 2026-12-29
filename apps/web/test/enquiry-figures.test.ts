import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/db/client";
import { contacts, enquiries } from "@/db/schema";
import { createApiKey, revokeApiKey } from "@/server/team-api";
import { seedSite, testDb } from "./helpers";

let db: Db;
let close: () => Promise<void>;
let siteId: string;
let key: { id: string; key: string };

vi.mock("@/db/client", () => ({ getDb: () => db }));
vi.mock("@/server/companies", () => ({ refreshCompanies: async () => undefined }));

const { GET } = await import("@/app/api/v1/figures/enquiries/route");

const ask = (query: string, bearer: string | null = key.key) =>
  GET(new Request(`http://localhost/api/v1/figures/enquiries?${query}`, { headers: bearer ? { Authorization: `Bearer ${bearer}` } : {} }));

async function contact(email: string) {
  const [row] = await db.insert(contacts).values({ emailNormalized: email, email, fullName: "Private Person", company: "Private Co", role: "COO" }).returning();
  return row!.id;
}

async function enquiry(contactId: string, submittedAt: string, over: Partial<typeof enquiries.$inferInsert> = {}) {
  const [row] = await db
    .insert(enquiries)
    .values({
      submissionId: crypto.randomUUID(),
      siteId,
      siteLabel: "tuego.ai",
      contactId,
      form: "walkthrough",
      submittedAt,
      fullName: "Private Person",
      workEmail: "private@acme.example",
      company: "Private Co",
      improve: "A private message",
      phone: "+971500000000",
      consentAnalytics: true,
      consentMarketing: false,
      ...over,
    })
    .returning();
  return row!.id;
}

beforeAll(async () => {
  ({ db, close } = await testDb());
  siteId = (await seedSite(db)).id;
  key = await createApiKey(db, "Report", "admin@example.test");
});
afterAll(() => close());
beforeEach(async () => {
  await db.delete(enquiries);
});

describe("GET /api/v1/figures/enquiries", () => {
  it("gives each enquiry's Dubai day, tags and outcome, and nothing about who enquired", async () => {
    const person = await contact("one@acme.example");
    const first = await enquiry(person, "2026-12-01T10:00:00Z", { utmSource: "linkedin", utmMedium: "paid_social", utmCampaign: "launch", utmContent: "video_a", status: "qualified", walkthroughHeld: true });
    // 21:30 UTC is already the next day in Dubai.
    const second = await enquiry(person, "2026-12-01T21:30:00Z");

    const res = await ask("from=2026-12-01&to=2026-12-02");

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({
      brand: "tuego",
      enquiries: [
        { id: first, day: "2026-12-01", contact: person, utm_source: "linkedin", utm_medium: "paid_social", utm_campaign: "launch", utm_content: "video_a", qualified: true, walkthrough_held: true },
        { id: second, day: "2026-12-02", contact: person, utm_source: null, utm_medium: null, utm_campaign: null, utm_content: null, qualified: false, walkthrough_held: false },
      ],
    });
  });

  it("leaves out spam, tests, samples and days outside the period", async () => {
    const person = await contact("two@acme.example");
    await enquiry(person, "2026-12-01T10:00:00Z", { isSpam: true });
    await enquiry(person, "2026-12-01T10:00:00Z", { isTest: true });
    await enquiry(person, "2026-12-01T10:00:00Z", { isSample: true });
    await enquiry(person, "2026-11-30T19:59:59Z");
    await enquiry(person, "2026-12-01T20:00:00Z");

    expect((await (await ask("from=2026-12-01&to=2026-12-01")).json()).enquiries).toEqual([]);
  });

  it("refuses a period that is missing, backwards or too long", async () => {
    for (const query of ["", "from=2026-12-01", "from=yesterday&to=2026-12-01", "from=2026-12-02&to=2026-12-01", "from=2026-09-01&to=2026-12-02"]) {
      const res = await ask(query);
      expect(res.status, query).toBe(400);
      expect((await res.json()).error).toBe("invalid_query");
    }
    expect((await ask("from=2026-09-01&to=2026-12-01")).status).toBe(200);
  });

  it("refuses a missing, unknown or revoked key", async () => {
    const old = await createApiKey(db, "Old", "admin@example.test");
    await revokeApiKey(db, old.id, "admin@example.test");
    for (const bearer of [null, "tt_unknown", old.key]) expect((await ask("from=2026-12-01&to=2026-12-02", bearer)).status).toBe(401);
  });
});
