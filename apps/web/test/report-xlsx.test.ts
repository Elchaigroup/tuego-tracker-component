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
    orgType: [{ key: "university", enquiries: 2, uniqueContacts: 2, qualifiedContacts: 1 }],
    gpu: [{ key: "H200", enquiries: 2, uniqueContacts: 2, qualifiedContacts: 1 }],
    duration: [{ key: "1–3 months", enquiries: 2, uniqueContacts: 2, qualifiedContacts: 1 }],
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
    const costRow = rows.find((r) => r[1] === "Cost per enquiry (AED)")!;
    expect(costRow[2]).toBeCloseTo(1234.5 / 12);

    const ads = wb.getWorksheet("Ad data (raw)")!;
    expect(ads.getRow(2).getCell(1).value).toBeInstanceOf(Date);
    expect(ads.getRow(2).getCell(8).value).toBe(600);
    expect(ads.getRow(2).getCell(7).value).toBe("");

    const quality = (wb.getWorksheet("Enquiry quality")!.getSheetValues() as unknown[][]).map((r) => r?.[2]);
    expect(quality).toEqual(expect.arrayContaining(["Qualified", "HR & hiring", "51-200", "University", "H200", "1–3 months", "(direct)", "(no campaign tag)", "(unmatched) spring"]));
  });

  it("uses spend and enquiries from the same platform or campaign", async () => {
    const sales = metrics({ spend: 564.2, enquiries: 9, uniqueContacts: 6, qualifiedContacts: 0, costPerQualified: null });
    const meta = metrics({ ...sales, spend: 963.2 });
    const google = metrics({ spend: 731.58, enquiries: 0, qualifiedContacts: 0, costPerQualified: null });
    const linkedin = metrics({ spend: 2203.5, enquiries: 0, qualifiedContacts: 0, costPerQualified: null });
    const current = report(sales);
    const wb = await load(await buildWorkbook({
      ...data,
      report: {
        ...current,
        totals: { ...sales, spend: 3898.28 },
        platforms: { meta, google_ads: google, linkedin },
        campaigns: [{ ...current.campaigns[0]!, platform: "meta" }],
      },
      platforms: ["meta", "google_ads", "linkedin"],
    }, englishT, "en"));

    const summary = wb.getWorksheet("Summary")!;
    const cost = (summary.getSheetValues() as unknown[][]).find((row) => row?.[1] === "Cost per enquiry (AED)")!;
    expect(cost[2] ?? null).toBeNull();
    expect(cost[3]).toBeCloseTo(1000 / 12);
    expect(cost[4] ?? null).toBeNull();

    const platforms = wb.getWorksheet("Platforms")!;
    const costColumn = headers(platforms).indexOf("Cost per enquiry (AED)") + 1;
    const qualifiedColumn = headers(platforms).indexOf("Cost per qualified (AED)") + 1;
    expect(platforms.getRow(2).getCell(costColumn).value).toBeCloseTo(963.2 / 9);
    expect(platforms.getRow(2).getCell(qualifiedColumn).value).toBeNull();
    for (const row of [3, 4, 5]) expect(platforms.getRow(row).getCell(costColumn).value).toBeNull();

    const campaigns = wb.getWorksheet("Campaigns")!;
    expect(campaigns.getRow(2).getCell(headers(campaigns).indexOf("Cost per enquiry (AED)") + 1).value).toBeCloseTo(564.2 / 9);
  });

  it("translates sheet names and headers", async () => {
    const wb = await load(await buildWorkbook(data, translatorFor("it"), "it"));
    expect(wb.worksheets.map((w) => w.name)).toContain("Campagne");
    expect(wb.getWorksheet("Riepilogo")).toBeDefined();
    const h = headers(wb.getWorksheet("Campagne")!);
    expect(h).toEqual(expect.arrayContaining(["Piattaforma", "Spesa (AED)", "Clic", "Tasso di qualificazione"]));
    expect(wb.getWorksheet("Campagne")!.getRow(2).getCell(h.indexOf("Stato") + 1).value).toBe("Attiva");
    const quality = (wb.getWorksheet("Qualità delle richieste")!.getSheetValues() as unknown[][]).map((r) => r?.[2]);
    expect(quality).toEqual(expect.arrayContaining(["(diretto)", "(non abbinata) spring", "Risorse umane e selezione", "Università"]));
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

describe("Excel workbook export: text that could read as a formula", () => {
  // Campaign and creative names come from the ad platforms; utm tags come from links anyone can share.
  const hostile = {
    equals: "=HYPERLINK(\"https://example.com\",\"Open\")",
    plus: "+1+1",
    minus: "-2+3",
    at: "@SUM(1,1)",
    tab: "\t=1+1",
    carriageReturn: "\r=1+1",
    phone: "+971 50 123 4567",
  };
  const campaign = data.report.campaigns[0]!;
  const tagged: ReportData = {
    ...data,
    report: {
      ...data.report,
      campaigns: [{
        ...campaign,
        campaignName: hostile.equals,
        utmCampaign: hostile.plus,
        creatives: [{ ...campaign.creatives[0]!, creativeName: hostile.at, utmContent: hostile.phone }],
      }],
    },
    rawTraffic: [{ ...data.rawTraffic[0]!, utmCampaign: hostile.minus, utmSource: hostile.tab, utmMedium: hostile.carriageReturn, utmContent: hostile.phone }],
  };

  const cell = (ws: ExcelJS.Worksheet, header: string) => ws.getRow(2).getCell(headers(ws).indexOf(header) + 1);

  const expectPlainText = (c: ExcelJS.Cell, text: string) => {
    expect(c.value).toBe(text);
    expect(c.type).toBe(ExcelJS.ValueType.String);
    expect(c.formula).toBeUndefined();
    expect(c.numFmt).toBe("@");
  };

  it("writes each of =, +, -, @, tab and carriage return as plain text", async () => {
    const wb = await load(await buildWorkbook(tagged, englishT, "en"));
    const campaigns = wb.getWorksheet("Campaigns")!;
    expectPlainText(cell(campaigns, "Campaign name"), hostile.equals);
    expectPlainText(cell(campaigns, "utm_campaign"), hostile.plus);
    const creatives = wb.getWorksheet("Creatives")!;
    expectPlainText(cell(creatives, "Creative name"), hostile.at);
    const traffic = wb.getWorksheet("Site traffic (raw)")!;
    expectPlainText(cell(traffic, "utm_campaign"), hostile.minus);
    expectPlainText(cell(traffic, "utm_source"), hostile.tab);
    // XML reads a raw carriage return back as a line feed; this was so before the Text format too. Either way it stays text.
    expectPlainText(cell(traffic, "utm_medium"), "\n=1+1");
  });

  it("keeps an international phone number exactly as it is, as text", async () => {
    const wb = await load(await buildWorkbook(tagged, englishT, "en"));
    expectPlainText(cell(wb.getWorksheet("Creatives")!, "utm_content"), "+971 50 123 4567");
    expectPlainText(cell(wb.getWorksheet("Site traffic (raw)")!, "utm_content"), "+971 50 123 4567");
  });

  it("leaves normal text and numbers as they were", async () => {
    const wb = await load(await buildWorkbook(tagged, englishT, "en"));
    const campaigns = wb.getWorksheet("Campaigns")!;
    const platform = cell(campaigns, "Platform");
    expect(platform.value).toBe("LinkedIn");
    expect(platform.numFmt).toBeUndefined();
    const spend = cell(campaigns, "Spend (AED)");
    expect(spend.value).toBe(1234.5);
    expect(spend.type).toBe(ExcelJS.ValueType.Number);
    expect(spend.numFmt).toBe("#,##0.00");
    const sessions = cell(wb.getWorksheet("Site traffic (raw)")!, "Sessions");
    expect(sessions.value).toBe(300);
    expect(sessions.numFmt).toBe("#,##0");
  });

  it("also writes as plain text a formula after leading spaces or a line break, a full-width sign, or a control character", async () => {
    const variants = [
      " =1+1",
      "  +1+1",
      "\n=1+1",
      "\u00a0=1+1",
      "\u3000-2+3",
      "\ufeff=1+1",
      "\uff1dHYPERLINK(\"https://example.com\",\"Open\")",
      "\uff0b1+1",
      "\uff0d2+3",
      "\uff20SUM(1,1)",
      "\u001f=1+1",
    ];
    const rows: ReportData = {
      ...data,
      rawTraffic: variants.map((utmSource, i) => ({ ...data.rawTraffic[0]!, utmSource, utmCampaign: `plain ${String(i)}` })),
    };
    const wb = await load(await buildWorkbook(rows, englishT, "en"));
    const traffic = wb.getWorksheet("Site traffic (raw)")!;
    const column = headers(traffic).indexOf("utm_source") + 1;
    const written: ExcelJS.Cell[] = [];
    traffic.eachRow((row, n) => { if (n > 1) written.push(row.getCell(column)); });
    // A raw control character is not allowed in the file's XML, so only check that it is text, not how it reads back.
    for (const text of variants.filter((v) => !v.startsWith("\u001f"))) {
      const c = written.find((w) => w.value === text);
      expect(c, JSON.stringify(text)).toBeDefined();
      expectPlainText(c!, text);
    }
    for (const c of written) {
      expect(c.type).toBe(ExcelJS.ValueType.String);
      expect(c.numFmt).toBe("@");
    }
    // Text that only contains a sign later on, or starts with a space before a word, is left as it was.
    const plain = cell(traffic, "utm_campaign");
    expect(String(plain.value).startsWith("plain ")).toBe(true);
    expect(plain.numFmt).toBeUndefined();
  });

  describe("signs hidden by encoding or control characters", () => {
    const encoded = [
      "_x003D_1+1",
      "_x002B_1+1",
      "_x002D_2+3",
      "_x0040_SUM(1,1)",
      "_x0020__x003D_1+1",
      "_xFF1D_1+1",
      "_x005F_x003D_1+1",
    ];
    const controlAfterSpace = [" \u0001=1+1", " \u0007+1+1", "  \u001b-2+3", "\u00a0\u0085@SUM(1,1)", " _x0001_=1+1"];
    const notFormulas = ["abc_x003D_1", "_x0041_BC", "plain text"];
    const all = [...encoded, ...controlAfterSpace, ...notFormulas];
    const rows: ReportData = {
      ...data,
      rawTraffic: all.map((utmSource, i) => ({ ...data.rawTraffic[0]!, utmSource, utmCampaign: `row ${String(i)}` })),
    };

    // Rows are found by their label: a raw control character cannot be read back from the file's XML unchanged.
    const sourceOf = async (text: string) => {
      const wb = await load(await buildWorkbook(rows, englishT, "en"));
      const traffic = wb.getWorksheet("Site traffic (raw)")!;
      const label = headers(traffic).indexOf("utm_campaign") + 1;
      const source = headers(traffic).indexOf("utm_source") + 1;
      let found: ExcelJS.Cell | undefined;
      traffic.eachRow((row, n) => {
        if (n > 1 && row.getCell(label).value === `row ${String(all.indexOf(text))}`) found = row.getCell(source);
      });
      expect(found, JSON.stringify(text)).toBeDefined();
      return found!;
    };

    // ExcelJS writes _xHHHH_ as it is and a spreadsheet reads it decoded, so "_x003D_1+1" reads back as "=1+1": that is
    // why it must be text. The stored value is not touched.
    it.each(encoded)("writes %j, an encoded sign, as plain text", async (text) => {
      const c = await sourceOf(text);
      expect(typeof c.value).toBe("string");
      expect(c.type).toBe(ExcelJS.ValueType.String);
      expect(c.formula).toBeUndefined();
      expect(c.numFmt).toBe("@");
    });

    it.each(controlAfterSpace)("writes %j, a sign after a space and a control character, as plain text", async (text) => {
      const c = await sourceOf(text);
      expect(c.type).toBe(ExcelJS.ValueType.String);
      expect(c.formula).toBeUndefined();
      expect(c.numFmt).toBe("@");
    });

    it.each(notFormulas)("leaves %j without the Text format: no sign at its start", async (text) => {
      const c = await sourceOf(text);
      expect(c.type).toBe(ExcelJS.ValueType.String);
      expect(c.numFmt).toBeUndefined();
    });
  });

  it("writes no formula anywhere in the workbook", async () => {
    const wb = await load(await buildWorkbook(tagged, englishT, "en"));
    for (const ws of wb.worksheets) ws.eachRow((row) => row.eachCell((c) => expect(c.type).not.toBe(ExcelJS.ValueType.Formula)));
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
