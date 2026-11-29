import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import type { PerformanceMetrics, PerformanceReport } from "@tuego/core";
import { englishT, translatorFor } from "@tuego/ui";
import type { ReportData, ReportTotalsAllSources } from "@/server/report-data";
import { buildWorkbook } from "@/server/report-xlsx";

const metrics = (over: Partial<PerformanceMetrics> = {}): PerformanceMetrics => ({
  spend: 1234.5,
  impressions: 50000,
  clicks: 800,
  videoViews: 1200,
  platformConversions: 7,
  sessions: 600,
  enquiries: 12,
  uniqueContacts: 10,
  qualifiedContacts: 4,
  costPerQualified: 308.63,
  overBenchmark: true,
  ...over,
});

const report = (m: PerformanceMetrics): PerformanceReport => ({
  benchmark: 200,
  campaigns: [
    {
      ...m,
      key: "linkedin:123",
      platform: "linkedin",
      campaignId: "123",
      campaignName: "TUEGO UAE launch",
      campaignStatus: "ACTIVE",
      utmCampaign: "tuego-launch",
      creatives: [{ ...m, creativeId: "c1", creativeName: "HR video", utmContent: "hr-video" }],
    },
  ],
  totals: m,
  unattributed: { enquiries: 3, uniqueContacts: 3, qualifiedContacts: 1, sessions: 400 },
  hasTraffic: true,
  platforms: { linkedin: m },
});

const all = (n: number): ReportTotalsAllSources => ({
  sessions: 1000 * n,
  engagedSessions: 600 * n,
  keyEvents: 20 * n,
  enquiries: 15 * n,
  uniqueContacts: 13 * n,
  qualifiedContacts: 5 * n,
  repeatContacts: n,
});

const data: ReportData = {
  range: { from: "2026-11-01", to: "2026-11-02" },
  previousRange: { from: "2026-10-30", to: "2026-10-31" },
  generatedAt: "2026-11-26T10:00:00.000Z",
  currency: "AED",
  currencies: ["AED"],
  hasSampleData: true,
  benchmark: 200,
  report: report(metrics()),
  previousReport: report(metrics({ spend: 1000, qualifiedContacts: 0, uniqueContacts: 0, costPerQualified: null })),
  all: all(2),
  previousAll: all(1),
  platforms: ["linkedin", "google_ads"],
  lastSync: { linkedin: "2026-11-26 09:30:00.123+00", ga4: null },
  daily: {
    dates: ["2026-11-01", "2026-11-02"],
    spend: [600, 634.5],
    clicks: [400, 400],
    impressions: [25000, 25000],
    sessions: [500, 500],
    engagedSessions: [300, 300],
    enquiries: [7, 8],
    spendByPlatform: { linkedin: [600, 634.5] },
  },
  traffic: [{ utmCampaign: "tuego-launch", utmSource: "linkedin", utmMedium: "paid_social", sessions: 600, engagedSessions: 400, totalUsers: 550, keyEvents: 12 }],
  breakdowns: {
    status: [{ key: "qualified", enquiries: 5, uniqueContacts: 5, qualifiedContacts: 5 }],
    workflow: [{ key: "hr_hiring", enquiries: 8, uniqueContacts: 7, qualifiedContacts: 3 }],
    companySize: [{ key: "51-200", enquiries: 8, uniqueContacts: 7, qualifiedContacts: 3 }],
    city: [{ key: "dubai", enquiries: 8, uniqueContacts: 7, qualifiedContacts: 3 }],
    decisionRole: [{ key: "decision_maker", enquiries: 8, uniqueContacts: 7, qualifiedContacts: 3 }],
    workflowFit: [{ key: "fits", enquiries: 8, uniqueContacts: 7, qualifiedContacts: 3 }],
    source: [{ key: "(direct)", enquiries: 2, uniqueContacts: 2, qualifiedContacts: 0 }],
    campaign: [
      { key: "(no campaign tag)", enquiries: 2, uniqueContacts: 2, qualifiedContacts: 0 },
      { key: "(unmatched) spring", enquiries: 1, uniqueContacts: 1, qualifiedContacts: 0 },
    ],
  },
  rawAds: [
    {
      date: "2026-11-01",
      platform: "linkedin",
      campaignId: "123",
      campaignName: "TUEGO UAE launch",
      campaignStatus: "ACTIVE",
      creativeId: "c1",
      creativeName: null,
      spend: 600,
      currency: "AED",
      impressions: 25000,
      clicks: 400,
      videoViews: 600,
      conversions: 3,
    },
  ],
  rawTraffic: [
    { date: "2026-11-01", utmCampaign: "tuego-launch", utmSource: "linkedin", utmMedium: "paid_social", utmContent: "hr-video", sessions: 300, engagedSessions: 200, totalUsers: 280, keyEvents: 6 },
  ],
};

async function load(buf: Buffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  return wb;
}

const headers = (ws: ExcelJS.Worksheet) => (ws.getRow(1).values as unknown[]).slice(1).map(String);

describe("Excel workbook export", () => {
  it("has every sheet, real numbers and blank cells for undefined ratios", async () => {
    const wb = await load(await buildWorkbook(data, englishT, "en"));
    expect(wb.worksheets.map((w) => w.name)).toEqual([
      "About",
      "Summary",
      "Platforms",
      "Campaigns",
      "Creatives",
      "Daily",
      "Ad data (raw)",
      "Site traffic (raw)",
      "Enquiry quality",
      "Definitions",
    ]);
    for (const ws of wb.worksheets) expect(ws.name.length).toBeLessThanOrEqual(31);

    const campaigns = wb.getWorksheet("Campaigns")!;
    const h = headers(campaigns);
    expect(h).toContain("Spend (AED)");
    const spend = campaigns.getRow(2).getCell(h.indexOf("Spend (AED)") + 1);
    expect(spend.value).toBe(1234.5);
    expect(spend.numFmt).toBe("#,##0.00");
    const ctr = campaigns.getRow(2).getCell(h.indexOf("CTR") + 1);
    expect(typeof ctr.value).toBe("number");
    expect(ctr.numFmt).toBe("0.00%");
    expect(h).not.toContain("Over benchmark");
    expect(h).toEqual(expect.arrayContaining(["Outbound clicks", "Landing page views", "GA4 sessions", "Walkthroughs held"]));

    const summary = wb.getWorksheet("Summary")!;
    const rows = summary.getSheetValues().slice(2) as unknown[][];
    const qualRate = rows.find((r) => r[1] === "Qualification rate")!;
    expect(qualRate[2]).toBeCloseTo(0.4);
    expect(qualRate[3] ?? null).toBeNull(); // previous period had no unique contacts
    const spendRow = rows.find((r) => r[1] === "Spend (AED)")!;
    expect(spendRow[4]).toBeCloseTo(0.2345);

    const ads = wb.getWorksheet("Ad data (raw)")!;
    expect(ads.getRow(2).getCell(1).value).toBeInstanceOf(Date);
    expect(ads.getRow(2).getCell(8).value).toBe(600);
    expect(ads.getRow(2).getCell(7).value).toBe("");

    const quality = (wb.getWorksheet("Enquiry quality")!.getSheetValues() as unknown[][]).map((r) => r?.[2]);
    expect(quality).toEqual(expect.arrayContaining(["Qualified", "HR & hiring", "51-200", "(direct)", "(no campaign tag)", "(unmatched) spring"]));
  });

  it("translates sheet names and headers", async () => {
    const wb = await load(await buildWorkbook(data, translatorFor("it"), "it"));
    expect(wb.worksheets.map((w) => w.name)).toContain("Campagne");
    expect(wb.getWorksheet("Riepilogo")).toBeDefined();
    const h = headers(wb.getWorksheet("Campagne")!);
    expect(h).toEqual(expect.arrayContaining(["Piattaforma", "Spesa (AED)", "Clic", "Tasso di qualificazione"]));
    expect(wb.getWorksheet("Campagne")!.getRow(2).getCell(h.indexOf("Stato") + 1).value).toBe("Attiva");
    const quality = (wb.getWorksheet("Qualità delle richieste")!.getSheetValues() as unknown[][]).map((r) => r?.[2]);
    expect(quality).toEqual(expect.arrayContaining(["(diretto)", "(non abbinata) spring", "Risorse umane e selezione"]));
  });

  it("contains no personal data fields", async () => {
    const wb = await load(await buildWorkbook(data, englishT, "en"));
    for (const ws of wb.worksheets) {
      for (const h of headers(ws)) expect(h).not.toMatch(/e-?mail|phone|full ?name|contact id|company name|improve/i);
      ws.eachRow((row) =>
        row.eachCell((cell) => {
          if (typeof cell.value === "string") expect(cell.value).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
        }),
      );
    }
  });
});

it("shows CAV registrations independently of Meta and keeps unavailable metrics blank", async () => {
  const old = data.report.campaigns[0]!;
  const campaign = { ...old, key: "meta:gcc", platform: "meta" as const, campaignId: "gcc" };
  const cav: ReportData = {
    ...data,
    brand: "cav",
    registrations: { total: 5, unmatched: 2, byCampaign: { "meta:gcc": 3 }, byPlatform: { meta: 3 }, talkToSales: 1, stripeTopUps: 2 },
    previousRegistrations: null,
    metaWebsiteRegistrations: { "meta:gcc": 8 },
    platforms: ["meta"],
    report: { ...data.report, campaigns: [campaign], platforms: { meta: campaign } },
  };
  const wb = await load(await buildWorkbook(cav, englishT, "en", "Center AI Vision"));
  const campaigns = wb.getWorksheet("Campaigns")!;
  const h = headers(campaigns);
  expect(campaigns.getRow(2).getCell(h.indexOf("Unique registrations") + 1).value).toBe(3);
  expect(campaigns.getRow(2).getCell(h.indexOf("Meta website registrations") + 1).value).toBe(8);
  const summary = wb.getWorksheet("Summary")!.getSheetValues().slice(2) as unknown[][];
  expect(summary.find((r) => r[1] === "Unique registrations")?.[2]).toBe(5);
  expect(summary.find((r) => r[1] === "Talk to sales (console)")?.[2]).toBe(1);
  expect(summary.find((r) => r[1] === "Confirmed Stripe top-ups")?.[2]).toBe(2);
  expect(summary.find((r) => r[1] === "Delivered GPU orders")?.[2] ?? null).toBeNull();
  expect(wb.getWorksheet("About")!.getSheetValues().flat()).not.toContain("LinkedIn");
});
