import { renderToStaticMarkup } from "react-dom/server";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { translatorFor } from "@tuego/ui";
import type { Db } from "@/db/client";
import { jobs, salesLineDays } from "@/db/schema";
import { lastDays } from "@/server/reporting";
import { formatPerQualified, lineOrderFromName, REPLY_SORT_LABELS, salesLines, salesTotals } from "@/server/sales-lines";
import { salesSyncRange, syncTuegoSales } from "@/server/tuego-sales";
import { testBrandDb } from "./helpers";

// The Sales page runs outside Next here: the brand and its database come from the test.
const current = vi.hoisted(() => ({ brandId: "nfc", db: null as unknown }));
vi.mock("@/lib/session", () => ({ requireUser: async () => ({ email: "reviewer@elchaigroup.com" }) }));
vi.mock("@/lib/brand", () => ({ brandDb: async () => ({ brandId: current.brandId, db: current.db }) }));
vi.mock("@/lib/i18n", async () => ({ getT: async () => ({ locale: "en", t: (await import("@tuego/ui")).translatorFor("en") }) }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

const origin = { utmSource: "meta", utmMedium: "paid_social", utmCampaign: "nfc_pilot", utmContent: "a1" };
const line = (outreachId: string, outreachName: string) => ({ outreachId, outreachName, lineOrder: lineOrderFromName(outreachName) });

let nfc: Awaited<ReturnType<typeof testBrandDb>>;
beforeEach(async () => {
  nfc = await testBrandDb("nfc");
});
afterEach(async () => {
  await nfc.close();
});

describe("NFC Sales lines", () => {
  it("adds up each line over the period, NFC 1 first, with replies by category, statuses and the leads' UTMs", async () => {
    const l2 = line("out-b", "NFC 2 · Inbound dealer applications");
    await nfc.db.insert(salesLineDays).values([
      { date: "2026-12-10", ...l2, leads: 2, drafts: 2, sent: 1, replies: { interested: 1 }, origins: [{ ...origin, leads: 2 }], qualified: 1, walkthroughs: 1, credits: 4 },
      {
        date: "2026-12-11",
        ...l2,
        leads: 3,
        drafts: 2,
        sent: 2,
        replies: { interested: 1, car_to_assess: 1 },
        origins: [{ ...origin, leads: 1 }, { ...origin, utmSource: "tiktok", leads: 2 }, { ...origin, utmSource: "google", leads: 3 }],
        qualified: 1,
        verifications: 1,
        credits: 2,
      },
      { date: "2026-12-11", ...line("out-a", "NFC 1 · Outbound UAE dealers"), leads: 5, drafts: 4, sent: 3, replies: { stop: 1 }, credits: 7 },
      { date: "2026-12-12", ...line("out-a", "NFC 1 · Outbound UAE dealers"), leads: 9, drafts: 9, sent: 9 },
      { date: "2026-12-10", ...line("out-z", "Pilot without a number"), leads: 1 },
    ]);
    const { lines, hasSampleData } = await salesLines(nfc.db, { from: "2026-12-10", to: "2026-12-11" });
    expect(hasSampleData).toBe(false);
    expect(lines.map((l) => l.outreachId)).toEqual(["out-a", "out-b", "out-z"]);
    expect(lines[0]).toMatchObject({ name: "NFC 1 · Outbound UAE dealers", order: 1, leads: 5, drafts: 4, sent: 3, replies: { stop: 1 }, repliesTotal: 1, qualified: 0, credits: 7, creditsPerQualified: null, origins: [] });
    expect(lines[1]).toMatchObject({ leads: 5, drafts: 4, sent: 3, replies: { interested: 2, car_to_assess: 1 }, repliesTotal: 3, qualified: 2, walkthroughs: 1, verifications: 1, credits: 6, creditsPerQualified: 3 });
    // Most leads first; meta's two days add up to 3, level with google, and equal counts go by their UTMs.
    expect(lines[1]!.origins).toEqual([
      { ...origin, utmSource: "google", leads: 3 },
      { ...origin, leads: 3 },
      { ...origin, utmSource: "tiktok", leads: 2 },
    ]);
    expect(salesTotals(lines)).toMatchObject({ leads: 11, qualified: 2, credits: 13, creditsPerQualified: 6.5 });
    expect(await salesLines(nfc.db, { from: "2026-12-13", to: "2026-12-14" })).toEqual({ lines: [], hasSampleData: false });
  });

  it("leaves sample rows out once TUEGO's own numbers are in the period, so no line shows twice", async () => {
    await nfc.db.insert(salesLineDays).values([
      { date: "2026-12-10", ...line("sample-nfc-1", "NFC 1 · Outbound UAE dealers"), leads: 4, isSample: true },
      { date: "2026-12-10", ...line("sample-nfc-2", "NFC 2 · Inbound dealer applications"), leads: 3, isSample: true },
    ]);
    const sampleOnly = await salesLines(nfc.db, { from: "2026-12-10", to: "2026-12-10" });
    expect(sampleOnly.hasSampleData).toBe(true);
    expect(sampleOnly.lines.map((l) => l.outreachId)).toEqual(["sample-nfc-1", "sample-nfc-2"]);
    await nfc.db.insert(salesLineDays).values({ date: "2026-12-10", ...line("out-a", "NFC 1 · Outbound UAE dealers"), leads: 2 });
    const synced = await salesLines(nfc.db, { from: "2026-12-10", to: "2026-12-10" });
    expect(synced).toMatchObject({ hasSampleData: false, lines: [{ outreachId: "out-a", leads: 2 }] });
    expect(synced.lines).toHaveLength(1);
  });

  it("counts a reply category it does not know in Other, not only in the total", async () => {
    await nfc.db.insert(salesLineDays).values({ date: "2026-12-10", ...line("out-a", "NFC 1 · Outbound UAE dealers"), replies: { interested: 1, other: 1, asked_for_price: 2 } });
    const [l] = (await salesLines(nfc.db, { from: "2026-12-10", to: "2026-12-10" })).lines;
    expect(l!.replies).toEqual({ interested: 1, other: 3 });
    expect(l!.repliesTotal).toBe(4);
  });

  it("has Italian for every reply category", () => {
    const t = translatorFor("it");
    for (const label of Object.values(REPLY_SORT_LABELS)) expect(t(label), label).not.toBe(label);
  });
});

describe("Sales page", () => {
  const render = async (brandId: string) => {
    current.brandId = brandId;
    current.db = nfc.db;
    const { default: SalesPage } = await import("@/app/(app)/sales/page");
    return renderToStaticMarkup(await SalesPage({ searchParams: Promise.resolve({ days: "7" }) }));
  };

  it("is NFC's only: other brands get a 404", async () => {
    for (const brand of ["tuego", "cav", "openreal"]) await expect(render(brand)).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("shows each line's statuses and Apollo credits per qualified dealer, with no Not recorded yet card", async () => {
    const day = lastDays(7).to;
    await nfc.db.insert(salesLineDays).values([
      { date: day, ...line("out-a", "NFC 1 · Outbound UAE dealers"), leads: 40, drafts: 30, sent: 20, replies: { interested: 3 }, qualified: 4, walkthroughs: 2, verifications: 1, credits: 90 },
      { date: day, ...line("out-b", "NFC 2 · Inbound dealer applications"), leads: 2, drafts: 1, sent: 1, credits: 0 },
    ]);
    const html = await render("nfc");
    for (const heading of ["Qualified dealers", "Walkthroughs held", "Business verifications started", "Apollo credits per qualified dealer", "NFC checklist"]) expect(html).toContain(heading);
    expect(html).toContain("<td>NFC 1 · Outbound UAE dealers</td><td>40</td><td>30</td><td>20</td><td>3</td><td>4</td><td>2</td><td>1</td><td>90</td><td>22.5</td>");
    expect(html).toContain("<td>NFC 2 · Inbound dealer applications</td><td>2</td><td>1</td><td>1</td><td>0</td><td>0</td><td>0</td><td>0</td><td>0</td><td>—</td>");
    expect(html).toContain("<th>Total</th><th>42</th><th>31</th><th>21</th><th>3</th><th>4</th><th>2</th><th>1</th><th>90</th><th>22.5</th>");
    expect(html).toContain("A UAE premium or collector-car dealership.");
    expect(html).not.toContain("Not recorded yet");
    expect(html).not.toContain("Sample data.");
  });
});

describe("TUEGO Sales sync", () => {
  const URL_SETTING = "NFC_TUEGO_SALES_NUMBERS_URL";
  const KEY_SETTING = "NFC_TUEGO_SALES_NUMBERS_KEY";
  const KEY = "nk_test_secret_value";
  const range = { from: "2026-12-10", to: "2026-12-11" };
  const answerDay = (over: Record<string, unknown> = {}) => ({
    date: "2026-12-10",
    outreach_id: "out-a",
    outreach_name: "NFC 1 · Outbound UAE dealers",
    leads: 5,
    drafts: 4,
    sent: 3,
    replies: { interested: 1 },
    origins: [
      { utm_source: "meta", utm_medium: "paid_social", utm_campaign: "nfc_pilot", utm_content: "a1", leads: 2 },
      // Leads a search or a list found carry no UTMs: not stored as an origin.
      { utm_source: null, utm_medium: null, utm_campaign: null, utm_content: null, leads: 3 },
    ],
    qualified: 1,
    walkthroughs: 1,
    verifications: 0,
    credits: 6,
    ...over,
  });
  const stub = (status: number, body: unknown) => {
    const calls: { url: string; key: string | null }[] = [];
    const fetcher = (async (input: URL | RequestInfo, init?: RequestInit) => {
      calls.push({ url: String(input), key: new Headers(init?.headers).get("X-Numbers-Key") });
      return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    }) as typeof fetch;
    return { fetcher, calls };
  };
  const rows = (db: Db) => db.select().from(salesLineDays).orderBy(salesLineDays.date, salesLineDays.outreachId);

  beforeEach(() => {
    vi.stubEnv(URL_SETTING, "https://tuego.example/api/sales/numbers");
    vi.stubEnv(KEY_SETTING, KEY);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("pulls the range with the key and stores one row per outreach per day; re-pulling overwrites", async () => {
    const first = stub(200, { time_zone: "Asia/Dubai", days: [answerDay(), answerDay({ outreach_id: "out-b", outreach_name: "NFC 2 · Inbound dealer applications", origins: [], credits: 0 })] });
    const job = await syncTuegoSales(nfc.db, "nfc", range, "cron", "vercel-cron", first.fetcher);
    expect(job).toMatchObject({ kind: "sales_sync", status: "succeeded", error: null, result: { source: "tuego_sales", timeZone: "Asia/Dubai", rows: 2, outreaches: 2 } });
    expect(first.calls).toEqual([{ url: "https://tuego.example/api/sales/numbers?from=2026-12-10&to=2026-12-11", key: KEY }]);
    expect(await rows(nfc.db)).toMatchObject([
      { date: "2026-12-10", outreachId: "out-a", lineOrder: 1, leads: 5, qualified: 1, walkthroughs: 1, credits: 6, isSample: false, origins: [{ utmSource: "meta", utmMedium: "paid_social", utmCampaign: "nfc_pilot", utmContent: "a1", leads: 2 }] },
      { date: "2026-12-10", outreachId: "out-b", lineOrder: 2, credits: 0, isSample: false },
    ]);

    // TUEGO restated the day and renamed the line: the same key is overwritten, not added.
    const again = stub(200, { time_zone: "Asia/Dubai", days: [answerDay({ outreach_name: "NFC 1 · Outbound UAE dealers (pilot)", leads: 8, qualified: 2, replies: {}, origins: [] })] });
    expect((await syncTuegoSales(nfc.db, "nfc", range, "manual", "admin@elchaigroup.com", again.fetcher)).status).toBe("succeeded");
    const after = await rows(nfc.db);
    expect(after).toHaveLength(2);
    expect(after[0]).toMatchObject({ outreachId: "out-a", outreachName: "NFC 1 · Outbound UAE dealers (pilot)", leads: 8, qualified: 2, replies: {}, origins: [] });
  });

  it("records a wrong key (401) as a failed sync, keeps the rows, and never stores the key", async () => {
    await nfc.db.insert(salesLineDays).values({ date: "2026-12-10", ...line("out-a", "NFC 1 · Outbound UAE dealers"), leads: 5 });
    const job = await syncTuegoSales(nfc.db, "nfc", range, "cron", "vercel-cron", stub(401, { error: "unauthorized" }).fetcher);
    expect(job).toMatchObject({ kind: "sales_sync", status: "failed", error: "TUEGO refused the numbers key (401)" });
    expect(await rows(nfc.db)).toMatchObject([{ leads: 5 }]);
    const [stored] = await nfc.db.select().from(jobs).where(eq(jobs.id, job.id));
    expect(JSON.stringify(stored)).not.toContain(KEY);
    expect((await syncTuegoSales(nfc.db, "nfc", range, "cron", undefined, stub(404, {}).fetcher)).error).toBe("TUEGO has no numbers key set (404)");
    expect((await syncTuegoSales(nfc.db, "nfc", range, "cron", undefined, stub(422, {}).fetcher)).error).toBe("TUEGO refused the date range (422)");
  });

  it("fails on an answer in another shape, without writing", async () => {
    const job = await syncTuegoSales(nfc.db, "nfc", range, "cron", undefined, stub(200, { time_zone: "Asia/Dubai", days: [answerDay({ leads: -1 })] }).fetcher);
    expect(job.status).toBe("failed");
    expect(job.error).toContain("days.0.leads");
    expect(await rows(nfc.db)).toEqual([]);
  });

  it("skips without calling TUEGO while the URL or key is unset", async () => {
    vi.stubEnv(KEY_SETTING, "");
    const s = stub(200, { time_zone: "Asia/Dubai", days: [] });
    const job = await syncTuegoSales(nfc.db, "nfc", range, "cron", undefined, s.fetcher);
    expect(job).toMatchObject({ kind: "sales_sync", status: "skipped", error: "NFC_TUEGO_SALES_NUMBERS_URL or NFC_TUEGO_SALES_NUMBERS_KEY is not set" });
    expect(s.calls).toEqual([]);
  });

  it("sends the key only over https and never follows a redirect", async () => {
    vi.stubEnv(URL_SETTING, "http://tuego.example/api/sales/numbers");
    const plain = stub(200, { time_zone: "Asia/Dubai", days: [] });
    expect(await syncTuegoSales(nfc.db, "nfc", range, "cron", undefined, plain.fetcher)).toMatchObject({ status: "failed", error: "TUEGO's numbers address must use https" });
    expect(plain.calls).toEqual([]);
    vi.stubEnv(URL_SETTING, "https://tuego.example/api/sales/numbers");
    let redirect: RequestRedirect | undefined;
    const seen = (async (_input: URL | RequestInfo, init?: RequestInit) => {
      redirect = init?.redirect;
      return new Response(JSON.stringify({ time_zone: "Asia/Dubai", days: [] }), { status: 200 });
    }) as typeof fetch;
    await syncTuegoSales(nfc.db, "nfc", range, "cron", undefined, seen);
    expect(redirect).toBe("error");
  });

  it("asks for the last days and today, never more than TUEGO's 92", () => {
    const now = new Date("2026-12-16T10:00:00Z");
    expect(salesSyncRange(7, now)).toEqual({ from: "2026-12-09", to: "2026-12-16" });
    // 21:00 UTC is already the next day in Dubai, where TUEGO and the page count days.
    expect(salesSyncRange(7, new Date("2026-12-16T21:00:00Z"))).toEqual({ from: "2026-12-10", to: "2026-12-17" });
    const long = salesSyncRange(500, now);
    expect((Date.parse(long.to) - Date.parse(long.from)) / 86_400_000 + 1).toBe(92);
    expect(formatPerQualified(null)).toBe("—");
    expect(formatPerQualified(7 / 3)).toBe("2.3");
  });
});
