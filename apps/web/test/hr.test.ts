import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "../src/db/schema";
import { hrApplicants, hrVisits } from "../src/db/hr-schema";
import type { Db } from "../src/db/client";
import { payNotice, cleanTag, dubaiDay, sourceOf, trackingLinks } from "../src/lib/hr";
import { createJob, jobCounts, listOpenJobs, updateJob, type JobInput } from "../src/server/hr/jobs";
import { cvType, deleteApplicant, getApplicant, getCv, listApplicants, purgeOldApplicants, saveApplication, setApplicantStatus } from "../src/server/hr/applicants";
import { dailyCounts, loadResults } from "../src/server/hr/results";
const dubaiToday = () => dubaiDay();

const client = new PGlite();
const db = drizzle(client, { schema }) as unknown as Db;
const job: JobInput = { title: "Sales Executive", department: "", location: "Dubai", employmentType: "", workplace: "", salary: "", payType: "paid", summary: "", description: "", requirements: "", questions: ["Licence?"], status: "open", campaigns: [] };
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 1, 2, 3]);

function form(over: Record<string, string | File> = {}) {
  const fd = new FormData();
  const base: Record<string, string | File> = { job: "sales-executive-dubai", submissionId: crypto.randomUUID(), fullName: "Sample Person", email: "Sample@Example.com", phone: "+971 50 000 0000", consent: "yes", q0: "Yes", utm_source: "tiktok", utm_campaign: "c1", utm_content: "a1", cv: new File([PDF], "my cv.pdf") };
  for (const [k, v] of Object.entries({ ...base, ...over })) fd.set(k, v);
  return fd;
}

beforeAll(async () => {
  await migrate(drizzle(client), { migrationsFolder: fileURLToPath(new URL("../drizzle", import.meta.url)) });
  const sql = ["0000_hr", "0001_pay", "0002_visit_kinds"].map((f) => readFileSync(new URL(`../drizzle-hr/${f}.sql`, import.meta.url), "utf8")).join("\n");
  await client.exec(sql);
  await client.exec(sql); // safe to run on every deploy
});
afterAll(() => client.close());

describe("where applicants come from", () => {
  it("reads the platform from tags, then the linking site", () => {
    expect(sourceOf({ utmSource: "Instagram", referrer: "" })).toBe("meta");
    expect(sourceOf({ utmSource: "newsletter", referrer: "" })).toBe("other");
    expect(sourceOf({ utmSource: "", referrer: "https://www.tiktok.com/@x" })).toBe("tiktok");
    expect(sourceOf({ utmSource: "", referrer: "https://careers.example.com/roles" }, ["careers.example.com"])).toBe("direct");
    expect(sourceOf({ utmSource: "", referrer: "" })).toBe("direct");
  });
  it("drops placeholders an ad platform did not fill in", () => {
    expect(cleanTag("{{ad.id}}")).toBe("");
    expect(cleanTag("__CID__")).toBe("");
    expect(cleanTag("{creative}")).toBe("");
    expect(cleanTag("120210")).toBe("120210");
    const url = (label: string) => trackingLinks("x").find((l) => l.label === label)!.url;
    expect(url("Microsoft ad")).toContain("utm_campaign={CampaignId}");
    expect(url("LinkedIn ad")).not.toContain("{");
    for (const l of trackingLinks("x")) expect(sourceOf({ utmSource: new URL(l.url).searchParams.get("utm_source")!, referrer: "" })).toBe(l.source);
    expect(trackingLinks("x")[0]!.url).toContain("utm_campaign={{campaign.id}}");
  });
});

describe("applications", () => {
  it("publishes a job and gives a second one with the same title its own link", async () => {
    expect((await createJob(db, job, "t")).slug).toBe("sales-executive-dubai");
    expect((await createJob(db, { ...job, status: "draft" }, "t")).slug).toBe("sales-executive-dubai-2");
    expect((await listOpenJobs(db)).length).toBe(1);
  });
  it("stores the person, their CV and their ad, once per submission", async () => {
    const fd = form();
    expect(await saveApplication(db, fd)).toEqual({ ok: true });
    expect(await saveApplication(db, fd)).toEqual({ ok: true });
    const { rows, total } = await listApplicants(db);
    expect(total).toBe(1);
    expect(rows[0]).toMatchObject({ source: "tiktok", utmContent: "a1", email: "sample@example.com", status: "new", answers: [{ q: "Licence?", a: "Yes" }] });
    const cv = await getCv(db, rows[0]!.id);
    expect(cv!.fileName).toBe("my cv.pdf");
    expect([...cv!.data]).toEqual([...PDF]);
  });
  it("refuses what is not a CV, missing consent, and jobs that are not live", async () => {
    expect(cvType(new TextEncoder().encode("<html>"))).toBeNull();
    expect(await saveApplication(db, form({ cv: new File(["<html>"], "cv.pdf") }))).toMatchObject({ ok: false, status: 400 });
    expect(await saveApplication(db, form({ consent: "" }))).toMatchObject({ ok: false, status: 400 });
    expect(await saveApplication(db, form({ job: "sales-executive-dubai-2" }))).toMatchObject({ ok: false, status: 404 });
    expect((await listApplicants(db)).total).toBe(1);
  });
  it("ignores bots quietly", async () => {
    expect(await saveApplication(db, form({ website: "http://spam" }))).toEqual({ ok: true });
    expect((await listApplicants(db)).total).toBe(1);
  });
  it("moves people along and keeps the history", async () => {
    const id = (await listApplicants(db)).rows[0]!.id;
    await setApplicantStatus(db, id, "shortlisted", "a@b");
    await setApplicantStatus(db, id, "nonsense", "a@b");
    const r = await getApplicant(db, id);
    expect(r!.a.status).toBe("shortlisted");
    expect(r!.events).toHaveLength(1);
  });
  it("treats search wildcards as plain text", async () => {
    expect((await listApplicants(db, { q: "%" })).total).toBe(0);
    expect((await listApplicants(db, { q: "sample" })).total).toBe(1);
  });
});

describe("unpaid jobs", () => {
  it("need the applicant to accept the pay, and never store an expected salary", async () => {
    const j = await createJob(db, { ...job, title: "Intern", payType: "unpaid" }, "t");
    expect(await saveApplication(db, form({ job: j.slug, email: "i@example.com" }))).toMatchObject({ ok: false, status: 400 });
    expect(await saveApplication(db, form({ job: j.slug, email: "i@example.com", payAccepted: payNotice("unpaid")!.accept, expectedSalary: "9000" }))).toEqual({ ok: true });
    const a = (await listApplicants(db, { job: j.id })).rows[0]!;
    expect(a).toMatchObject({ payType: "unpaid", expectedSalary: "" });
    expect(a.payAcceptedAt).not.toBeNull();
    // A page opened before the job changed from unpaid to allowance carries the wrong agreement.
    await updateJob(db, j.id, { ...job, title: "Intern", payType: "allowance", salary: "AED 1,500 a month" });
    expect(await saveApplication(db, form({ job: j.slug, payAccepted: payNotice("unpaid")!.accept }))).toMatchObject({ ok: false });
    await deleteApplicant(db, a.id);
    await updateJob(db, j.id, { ...job, title: "Intern", status: "closed" });
  });
});

describe("results", () => {
  it("counts spend only for campaigns that belong to a job", async () => {
    const [open] = await listOpenJobs(db);
    const today = dubaiToday();
    await db.insert(hrVisits).values({ jobId: open!.id, source: "tiktok", utmCampaign: "c1", utmContent: "a1" });
    await db.insert(schema.adCampaigns).values([{ platform: "tiktok", id: "c1", name: "Hiring" }, { platform: "tiktok", id: "c2", name: "TUEGO launch" }]);
    await db.insert(schema.adCreatives).values({ platform: "tiktok", id: "a1", campaignId: "c1", name: "Video 2" });
    await db.insert(schema.adInsightsDaily).values([
      { platform: "tiktok", date: today, campaignId: "c1", creativeId: "a1", spend: 50 },
      { platform: "tiktok", date: today, campaignId: "c2", creativeId: "z", spend: 999 },
    ]);
    let r = await loadResults(db, { from: today, to: today });
    expect(r.totalSpend).toBe(50);
    expect(r.ads).toHaveLength(1);
    expect(r.ads[0]).toMatchObject({ label: "Video 2", spend: 50, visits: 1, applicants: 1, shortlisted: 1 });
    expect(r.sources.find((s) => s.source === "tiktok")).toMatchObject({ spend: 50, applicants: 1 });
    // Someone arriving on the home page, and starting a form, are counted apart from opening a job.
    await db.insert(hrVisits).values([{ kind: "visit", source: "tiktok" }, { kind: "visit", jobId: open!.id, source: "meta" }, { kind: "start", jobId: open!.id, source: "meta" }]);
    const k = await loadResults(db, { from: today, to: today });
    expect(k.sources.find((s) => s.source === "meta")).toMatchObject({ visitors: 1, started: 1, visits: 0 });
    expect(k.sources.find((s) => s.source === "tiktok")).toMatchObject({ visitors: 1, visits: 1 });
    expect((await jobCounts(db)).get(open!.id)!.visits).toBe(1);
    expect(await dailyCounts(db, hrVisits, [today], "visit")).toEqual([2]);
    await updateJob(db, open!.id, { ...job, campaigns: ["tiktok:c2"] });
    r = await loadResults(db, { from: today, to: today });
    expect(r.totalSpend).toBe(1049);
    expect(await dailyCounts(db, hrApplicants, [today])).toEqual([1]);
  });
});

describe("privacy", () => {
  it("deletes people after the time the form promises, except hires", async () => {
    const id = (await listApplicants(db)).rows[0]!.id;
    const later = new Date(Date.now() + 400 * 86_400_000);
    await setApplicantStatus(db, id, "hired", "a@b");
    expect(await purgeOldApplicants(db, later)).toBe(0);
    await setApplicantStatus(db, id, "rejected", "a@b");
    expect(await purgeOldApplicants(db)).toBe(0);
    expect(await purgeOldApplicants(db, later)).toBe(1);
    expect(await getCv(db, id)).toBeNull();
  });
  it("deletes a person with their CV", async () => {
    await saveApplication(db, form());
    const id = (await listApplicants(db)).rows[0]!.id;
    await deleteApplicant(db, id);
    expect(await getCv(db, id)).toBeNull();
  });
});
