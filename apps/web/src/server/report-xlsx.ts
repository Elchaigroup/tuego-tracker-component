import ExcelJS from "exceljs";
import { LABELS, type PerformanceMetrics, type Platform } from "@tuego/core";
import { campaignState, type Locale, type Translate } from "@tuego/ui";
import { derive, hasMixedOutcomeCosts, type BreakdownDimension, type ReportData } from "./report-data";

// The Excel workbook export: every number behind the report, as real numbers, for pivot tables and charts.
// Aggregates only (ReportData carries no names, emails, phone numbers or free text), so the file can be shared.

const MONEY = "#,##0.00";
const INT = "#,##0";
const DEC = "#,##0.00";
const PCT = "0.00%";
const DATE = "yyyy-mm-dd";
const TEXT = "@";

type Cell = string | number | Date | null;

interface Col<R> {
  header: string;
  value: (r: R) => Cell;
  /** Excel number format for numeric and date cells. */
  fmt?: string;
  width?: number;
}

const SOURCE_LABEL: Record<string, string> = { ...LABELS.platform, ga4: "GA4" };
const SYNC_SOURCES = ["linkedin", "google_ads", "meta", "microsoft_ads", "tiktok", "ga4"];

const asDate = (iso: string) => new Date(`${iso}T00:00:00Z`);

/** "2026-11-26 10:00 UTC" from an ISO or Postgres timestamp; the input as-is if it can't be parsed. */
function utcText(ts: string): string {
  const d = new Date(ts.replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00"));
  return Number.isNaN(d.getTime()) ? ts : `${d.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

/** Excel sheet names: at most 31 characters, none of []:*?/\ and unique in the workbook. */
function sheetName(wb: ExcelJS.Workbook, name: string): string {
  const base = name.replace(/[[\]:*?/\\]/g, " ").trim().slice(0, 31) || "Sheet";
  let out = base;
  for (let i = 2; wb.getWorksheet(out); i++) out = `${base.slice(0, 28)} ${i}`;
  return out;
}

const pctChange = (cur: number | null, prev: number | null) => (cur == null || prev == null || prev === 0 ? null : (cur - prev) / Math.abs(prev));

const allIntegers = (xs: number[]) => xs.every((x) => Number.isInteger(x));

function styleHeader(row: ExcelJS.Row) {
  row.font = { bold: true };
  row.eachCell((c) => {
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8EEF4" } };
    c.alignment = { vertical: "middle", wrapText: false };
    c.border = { bottom: { style: "thin", color: { argb: "FFB0B8C0" } } };
  });
}

// Some text comes from outside the team: utm tags on links anyone can share, and campaign and creative names from the
// ad platforms. A value starting with one of these characters could be read as a formula. ExcelJS writes every string as
// a string cell, which Excel does not evaluate on opening; the Text format also keeps it text if someone edits the cell,
// and shows the value unchanged, so "+971 50 123 4567" still reads exactly that. Numbers are not touched. Applied only
// here, at the export: the stored data stays as it is. (A leading apostrophe would show in the cell, so it is not used.)
// Spreadsheets also start a formula after leading spaces or line breaks, and some read the full-width ＝ ＋ － ＠ as
// the plain ones, so those count too; so does any text that starts with a control character. Encoded characters
// (_xHHHH_) are read first and control characters left out, so neither can hide the sign.
const FORMULA_SIGN = /^\s*[=+\-@\uff1d\uff0b\uff0d\uff20]/u;

// Spreadsheets read _xHHHH_ in a cell's text as that character (_x003D_ is =). Decoded until nothing changes, so a
// code that spells another code is caught too; this only decides the format, the cell keeps its text as it was.
const ENCODED_CHARACTER = /_x([0-9A-Fa-f]{4})_/g;

function decoded(text: string): string {
  let now = text;
  for (let pass = 0; pass < 4; pass++) {
    const next = now.replace(ENCODED_CHARACTER, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));
    if (next === now) break;
    now = next;
  }
  return now;
}

function isControl(code: number): boolean {
  return code < 0x20 || code === 0x7f || (code >= 0x80 && code <= 0x9f);
}

function withoutControlCharacters(text: string): string {
  let kept = "";
  for (const character of text) if (!isControl(character.codePointAt(0) ?? 0)) kept += character;
  return kept;
}

function formulaLike(text: string): boolean {
  if (text.length > 0 && isControl(text.charCodeAt(0))) return true;
  return FORMULA_SIGN.test(withoutControlCharacters(decoded(text)));
}

function keepAsText(row: ExcelJS.Row) {
  row.eachCell((c) => {
    if (typeof c.value === "string" && formulaLike(c.value)) c.numFmt = TEXT;
  });
}

function textWidth(v: Cell): number {
  if (v == null) return 0;
  if (v instanceof Date) return 10;
  if (typeof v === "number") return Math.min(String(Math.round(v)).length + 5, 18);
  return v.length;
}

/** A table on a new sheet: translated bold header, frozen header (and first column), auto-filter, widths, number formats. */
function addTable<R>(
  wb: ExcelJS.Workbook,
  name: string,
  cols: Col<R>[],
  rows: R[],
  opts: { freezeFirstColumn?: boolean; total?: R } = {},
): ExcelJS.Worksheet {
  const ws = wb.addWorksheet(sheetName(wb, name), {
    views: [{ state: "frozen", xSplit: opts.freezeFirstColumn ? 1 : 0, ySplit: 1 }],
  });
  styleHeader(ws.addRow(cols.map((c) => c.header)));
  const write = (r: R) => {
    const row = ws.addRow(cols.map((c) => c.value(r) ?? null));
    cols.forEach((c, i) => {
      if (c.fmt) row.getCell(i + 1).numFmt = c.fmt;
    });
    return row;
  };
  for (const r of rows) write(r);
  if (cols.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(rows.length + 1, 1), column: cols.length } };
  if (opts.total) write(opts.total).font = { bold: true };

  const all = opts.total ? [...rows, opts.total] : rows;
  cols.forEach((c, i) => {
    const longest = Math.max(c.header.length + 3, ...all.slice(0, 2000).map((r) => textWidth(c.value(r))));
    ws.getColumn(i + 1).width = c.width ?? Math.min(Math.max(longest + 2, 10), 60);
  });
  return ws;
}

/** Metric columns shared by Platforms, Campaigns and Creatives. */
function metricCols<R>(t: Translate, money: (h: string) => string, m: (r: R) => PerformanceMetrics, showCosts: (r: R) => boolean = () => true): Col<R>[] {
  const d = (r: R) => derive(m(r));
  return [
    { header: money(t("Spend")), value: (r) => m(r).spend, fmt: MONEY },
    { header: t("Impressions"), value: (r) => m(r).impressions, fmt: INT },
    { header: t("Clicks"), value: (r) => m(r).clicks, fmt: INT },
    { header: "CTR", value: (r) => d(r).ctr, fmt: PCT },
    { header: money("CPC"), value: (r) => d(r).cpc, fmt: MONEY },
    { header: money("CPM"), value: (r) => d(r).cpm, fmt: MONEY },
    { header: t("Video views"), value: (r) => m(r).videoViews, fmt: INT },
    { header: money(t("Cost per view")), value: (r) => d(r).costPerView, fmt: MONEY },
    { header: t("Platform conversions"), value: (r) => m(r).platformConversions, fmt: DEC },
    { header: t("Outbound clicks"), value: (r) => m(r).outboundClicks ?? null, fmt: INT },
    { header: t("Landing page views"), value: (r) => m(r).landingPageViews ?? null, fmt: INT },
    { header: t("GA4 sessions"), value: (r) => m(r).measuredSessions ?? null, fmt: INT },
    { header: t("Enquiries"), value: (r) => m(r).enquiries, fmt: INT },
    { header: t("Unique contacts"), value: (r) => m(r).uniqueContacts, fmt: INT },
    { header: t("Qualified|count"), value: (r) => m(r).qualifiedContacts, fmt: INT },
    { header: t("Walkthroughs held"), value: (r) => m(r).walkthroughsHeld ?? null, fmt: INT },
    { header: money(t("Cost per enquiry")), value: (r) => showCosts(r) ? d(r).costPerEnquiry : null, fmt: MONEY },
    { header: money(t("Cost per qualified")), value: (r) => showCosts(r) ? d(r).costPerQualified : null, fmt: MONEY },
    { header: t("Enquiry rate"), value: (r) => d(r).enquiryRate, fmt: PCT },
    { header: t("Qualification rate"), value: (r) => d(r).qualificationRate, fmt: PCT },
  ];
}

const emptyMetrics = (): PerformanceMetrics => ({
  spend: 0,
  impressions: 0,
  clicks: 0,
  videoViews: 0,
  platformConversions: 0,
  sessions: 0,
  enquiries: 0,
  uniqueContacts: 0,
  qualifiedContacts: 0,
  costPerQualified: null,
  overBenchmark: false,
});

export async function buildWorkbook(data: ReportData, t: Translate, lang: Locale, brandName = "TUEGO"): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = `${brandName} Tracker`;
  wb.created = new Date(data.generatedAt);

  const cur = data.currency;
  const isCav = data.brand === "cav";
  const money = (h: string) => `${h} (${cur})`;
  const platformLabel = (p: string) => SOURCE_LABEL[p] ?? p;
  const decFmt = (xs: number[]) => (allIntegers(xs) ? INT : DEC);

  const names = {
    about: t("About"),
    summary: t("Summary"),
    platforms: t("Platforms"),
    campaigns: t("Campaigns"),
    creatives: t("Creatives"),
    daily: t("Daily"),
    ads: t("Ad data (raw)"),
    traffic: t("Site traffic (raw)"),
    quality: t("Enquiry quality"),
    definitions: t("Definitions"),
  };

  // 1. About (filled in last so it can list the final sheet names, but added first so it opens first).
  const about = wb.addWorksheet(sheetName(wb, names.about));

  // 2. Summary
  type Kpi = { label: string; cur: number | null; prev: number | null; fmt: string };
  const tot = data.report.totals;
  const prevTot = data.previousReport.totals;
  const dc = derive(tot);
  const dp = derive(prevTot);
  const mixedCosts = hasMixedOutcomeCosts(data.report);
  const mixedPreviousCosts = hasMixedOutcomeCosts(data.previousReport);
  const kpis: Kpi[] = [
    { label: money(t("Spend")), cur: tot.spend, prev: prevTot.spend, fmt: MONEY },
    { label: t("Impressions"), cur: tot.impressions, prev: prevTot.impressions, fmt: INT },
    { label: t("Clicks"), cur: tot.clicks, prev: prevTot.clicks, fmt: INT },
    { label: "CTR", cur: dc.ctr, prev: dp.ctr, fmt: PCT },
    { label: money("CPC"), cur: dc.cpc, prev: dp.cpc, fmt: MONEY },
    { label: money("CPM"), cur: dc.cpm, prev: dp.cpm, fmt: MONEY },
    { label: t("Video views"), cur: tot.videoViews, prev: prevTot.videoViews, fmt: INT },
    { label: money(t("Cost per view")), cur: dc.costPerView, prev: dp.costPerView, fmt: MONEY },
    { label: t("Platform conversions"), cur: tot.platformConversions, prev: prevTot.platformConversions, fmt: DEC },
    ...(isCav ? [
      { label: t("Unique registrations"), cur: data.registrations?.total ?? null, prev: data.previousRegistrations?.total ?? null, fmt: INT },
      { label: t("Talk to sales (console)"), cur: data.registrations?.talkToSales ?? null, prev: data.previousRegistrations?.talkToSales ?? null, fmt: INT },
      { label: t("Confirmed Stripe top-ups"), cur: data.registrations?.stripeTopUps ?? null, prev: data.previousRegistrations?.stripeTopUps ?? null, fmt: INT },
      { label: t("Delivered GPU orders"), cur: null, prev: null, fmt: INT },
    ] : []),
    { label: t("Site sessions (all sources)"), cur: data.all.sessions, prev: data.previousAll.sessions, fmt: INT },
    { label: t("Sessions from paid campaigns"), cur: tot.sessions, prev: prevTot.sessions, fmt: INT },
    { label: t("Enquiries (all sources)"), cur: data.all.enquiries, prev: data.previousAll.enquiries, fmt: INT },
    { label: t("Enquiries from paid campaigns"), cur: tot.enquiries, prev: prevTot.enquiries, fmt: INT },
    ...(data.buyerRequests || data.previousBuyerRequests ? [
      { label: t("Buyer requests"), cur: data.buyerRequests?.total ?? 0, prev: data.previousBuyerRequests?.total ?? 0, fmt: INT },
      { label: t("Buyer requests with contact"), cur: data.buyerRequests?.withContact ?? 0, prev: data.previousBuyerRequests?.withContact ?? 0, fmt: INT },
      { label: t("Buyer requests, contact withheld"), cur: data.buyerRequests?.contactWithheld ?? 0, prev: data.previousBuyerRequests?.contactWithheld ?? 0, fmt: INT },
    ] : []),
    { label: t("Unique contacts (all sources)"), cur: data.all.uniqueContacts, prev: data.previousAll.uniqueContacts, fmt: INT },
    { label: t("Qualified contacts (all sources)"), cur: data.all.qualifiedContacts, prev: data.previousAll.qualifiedContacts, fmt: INT },
    { label: t("Qualified from paid campaigns"), cur: tot.qualifiedContacts, prev: prevTot.qualifiedContacts, fmt: INT },
    { label: money(t("Cost per enquiry")), cur: mixedCosts ? null : dc.costPerEnquiry, prev: mixedPreviousCosts ? null : dp.costPerEnquiry, fmt: MONEY },
    { label: money(t("Cost per qualified")), cur: mixedCosts ? null : dc.costPerQualified, prev: mixedPreviousCosts ? null : dp.costPerQualified, fmt: MONEY },
    { label: t("Historical tracker reference") + " (AED)", cur: data.benchmark, prev: data.previousReport.benchmark, fmt: MONEY },
    { label: t("Qualification rate"), cur: dc.qualificationRate, prev: dp.qualificationRate, fmt: PCT },
    { label: t("Repeat contacts"), cur: data.all.repeatContacts, prev: data.previousAll.repeatContacts, fmt: INT },
    { label: t("Engaged sessions"), cur: data.all.engagedSessions, prev: data.previousAll.engagedSessions, fmt: INT },
    { label: t("Key events"), cur: data.all.keyEvents, prev: data.previousAll.keyEvents, fmt: DEC },
  ];
  const summary = addTable<Kpi>(
    wb,
    names.summary,
    [
      { header: "KPI", value: (k) => k.label },
      { header: t("Current"), value: (k) => k.cur },
      { header: t("Previous"), value: (k) => k.prev },
      { header: t("Change (%)"), value: (k) => pctChange(k.cur, k.prev), fmt: PCT },
    ],
    kpis,
    { freezeFirstColumn: true },
  );
  kpis.forEach((k, i) => {
    const row = summary.getRow(i + 2);
    row.getCell(2).numFmt = k.fmt;
    row.getCell(3).numFmt = k.fmt;
  });
  summary.getColumn(2).width = 16;
  summary.getColumn(3).width = 16;

  // 3. Platforms
  const platformKeys = [...new Set<Platform>([...data.platforms, ...(Object.keys(data.report.platforms) as Platform[])])];
  type PRow = { label: string; m: PerformanceMetrics; showCosts: boolean };
  addTable<PRow>(
    wb,
    names.platforms,
    [{ header: t("Platform"), value: (r) => r.label }, ...metricCols<PRow>(t, money, (r) => r.m, (r) => r.showCosts)],
    platformKeys.map((p) => ({ label: platformLabel(p), m: data.report.platforms[p] ?? emptyMetrics(), showCosts: true })),
    { freezeFirstColumn: true, total: { label: t("Total (paid, matched)"), m: tot, showCosts: !mixedCosts } },
  );

  // 4. Campaigns
  const campaigns = data.report.campaigns;
  type C = (typeof campaigns)[number];
  addTable<C>(
    wb,
    names.campaigns,
    [
      { header: t("Platform"), value: (c) => platformLabel(c.platform) },
      { header: t("Campaign ID"), value: (c) => c.campaignId },
      { header: t("Campaign name"), value: (c) => c.campaignName },
      { header: t("Status"), value: (c) => t(`${{ active: "Active", paused: "Paused", ended: "Ended", unknown: "Unknown" }[campaignState(c.campaignStatus)]}|campaign`) },
      { header: t("Platform status"), value: (c) => c.campaignStatus ?? "" },
      { header: "utm_campaign", value: (c) => c.utmCampaign ?? "" },
      ...(isCav ? [
        { header: t("Unique registrations"), value: (c: C) => data.registrations ? data.registrations.byCampaign[c.key] ?? 0 : null, fmt: INT },
        { header: t("Meta website registrations"), value: (c: C) => data.metaWebsiteRegistrations?.[c.key] ?? null, fmt: INT },
      ] : []),
      ...metricCols<C>(t, money, (c) => c),
    ],
    campaigns,
  );

  // 5. Creatives
  type CR = { c: C; cr: C["creatives"][number] };
  addTable<CR>(
    wb,
    names.creatives,
    [
      { header: t("Platform"), value: (r) => platformLabel(r.c.platform) },
      { header: t("Campaign ID"), value: (r) => r.c.campaignId },
      { header: t("Campaign name"), value: (r) => r.c.campaignName },
      { header: t("Creative ID"), value: (r) => r.cr.creativeId ?? "" },
      { header: t("Creative name"), value: (r) => r.cr.creativeName },
      { header: "utm_content", value: (r) => r.cr.utmContent ?? "" },
      ...metricCols<CR>(t, money, (r) => r.cr),
    ],
    campaigns.flatMap((c) => c.creatives.map((cr) => ({ c, cr }))),
  );

  // 6. Daily
  const daily = data.daily;
  const dailyPlatforms = [...new Set<string>([...data.platforms, ...Object.keys(daily.spendByPlatform)])];
  addTable<number>(
    wb,
    names.daily,
    [
      { header: t("Date"), value: (i) => asDate(daily.dates[i]!), fmt: DATE, width: 12 },
      { header: money(t("Spend")), value: (i) => daily.spend[i] ?? 0, fmt: MONEY },
      { header: t("Impressions"), value: (i) => daily.impressions[i] ?? 0, fmt: INT },
      { header: t("Clicks"), value: (i) => daily.clicks[i] ?? 0, fmt: INT },
      { header: t("Site sessions"), value: (i) => daily.sessions[i] ?? 0, fmt: INT },
      { header: t("Engaged sessions"), value: (i) => daily.engagedSessions[i] ?? 0, fmt: INT },
      { header: t("Enquiries"), value: (i) => daily.enquiries[i] ?? 0, fmt: INT },
      ...dailyPlatforms.map((p): Col<number> => ({
        header: money(t("Spend: {platform}", { platform: platformLabel(p) })),
        value: (i) => daily.spendByPlatform[p]?.[i] ?? 0,
        fmt: MONEY,
      })),
    ],
    daily.dates.map((_, i) => i),
    { freezeFirstColumn: true },
  );

  // 7. Ad data (raw)
  type Ad = ReportData["rawAds"][number];
  addTable<Ad>(
    wb,
    names.ads,
    [
      { header: t("Date"), value: (r) => asDate(r.date), fmt: DATE, width: 12 },
      { header: t("Platform"), value: (r) => platformLabel(r.platform) },
      { header: t("Campaign ID"), value: (r) => r.campaignId },
      { header: t("Campaign name"), value: (r) => r.campaignName },
      { header: t("Platform status"), value: (r) => r.campaignStatus ?? "" },
      { header: t("Creative ID"), value: (r) => r.creativeId },
      { header: t("Creative name"), value: (r) => r.creativeName ?? "" },
      { header: t("Spend"), value: (r) => r.spend, fmt: MONEY },
      { header: t("Currency"), value: (r) => r.currency },
      { header: t("Impressions"), value: (r) => r.impressions, fmt: INT },
      { header: t("Clicks"), value: (r) => r.clicks, fmt: INT },
      { header: t("Video views"), value: (r) => r.videoViews, fmt: INT },
      { header: t("Platform conversions"), value: (r) => r.conversions, fmt: decFmt(data.rawAds.map((r) => r.conversions)) },
    ],
    data.rawAds,
  );

  // 8. Site traffic (raw)
  type Tr = ReportData["rawTraffic"][number];
  addTable<Tr>(
    wb,
    names.traffic,
    [
      { header: t("Date"), value: (r) => asDate(r.date), fmt: DATE, width: 12 },
      { header: "utm_campaign", value: (r) => r.utmCampaign ?? "" },
      { header: "utm_source", value: (r) => r.utmSource ?? "" },
      { header: "utm_medium", value: (r) => r.utmMedium ?? "" },
      { header: "utm_content", value: (r) => r.utmContent ?? "" },
      { header: t("Sessions"), value: (r) => r.sessions, fmt: INT },
      { header: t("Engaged sessions"), value: (r) => r.engagedSessions, fmt: INT },
      { header: t("Users"), value: (r) => r.totalUsers, fmt: INT },
      { header: t("Key events"), value: (r) => r.keyEvents, fmt: decFmt(data.rawTraffic.map((r) => r.keyEvents)) },
    ],
    data.rawTraffic,
  );

  // 9. Enquiry quality: one long table, every dimension.
  const dimensionLabel: Record<BreakdownDimension, string> = {
    status: t("Qualification status"),
    workflow: t("Workflow"),
    companySize: t("Company size"),
    city: t("City"),
    orgType: t("Organisation type"),
    gpu: t("GPU"),
    duration: t("Duration"),
    decisionRole: t("Role in the decision"),
    workflowFit: t("Workflow fit"),
    source: t("Source"),
    campaign: t("Campaign"),
  };
  const labelled: Partial<Record<BreakdownDimension, Record<string, string>>> = {
    status: LABELS.status,
    workflow: LABELS.workflow,
    city: LABELS.city,
    orgType: LABELS.orgType,
    decisionRole: LABELS.decisionRole,
    workflowFit: LABELS.workflowFit,
  };
  const valueLabel = (dim: BreakdownDimension, key: string): string => {
    const labels = labelled[dim];
    if (labels) return labels[key] ? t(labels[key]) : key;
    if (key === "(direct)") return t("(direct)");
    if (key === "(no campaign tag)") return t("(no campaign tag)");
    if (key.startsWith("(unmatched) ")) return t("(unmatched) {tag}", { tag: key.slice("(unmatched) ".length) });
    return key;
  };
  type Q = { dim: BreakdownDimension; key: string; enquiries: number; uniqueContacts: number; qualifiedContacts: number };
  const quality: Q[] = (Object.keys(dimensionLabel) as BreakdownDimension[]).flatMap((dim) => (data.breakdowns[dim] ?? []).map((r) => ({ dim, ...r })));
  addTable<Q>(
    wb,
    names.quality,
    [
      { header: t("Dimension"), value: (r) => dimensionLabel[r.dim] },
      { header: t("Value"), value: (r) => valueLabel(r.dim, r.key) },
      { header: t("Enquiries"), value: (r) => r.enquiries, fmt: INT },
      { header: t("Unique contacts"), value: (r) => r.uniqueContacts, fmt: INT },
      { header: t("Qualified|count"), value: (r) => r.qualifiedContacts, fmt: INT },
      { header: t("Qualification rate"), value: (r) => (r.uniqueContacts > 0 ? r.qualifiedContacts / r.uniqueContacts : null), fmt: PCT },
    ],
    quality,
  );

  // 10. Definitions
  const definitions: [string, string][] = [
    ...(isCav ? [[t("Historical tracker reference"), t("The historical reference is not an approved target.")] as [string, string]] : []),
    [t("Spend"), t("Ad spend reported by LinkedIn, Google Ads and Meta for the period, in the account currency.")],
    [t("Impressions"), t("Times an ad was shown, as reported by each platform.")],
    [t("Clicks"), t("Clicks on an ad, as reported by each platform.")],
    ["CTR", t("Click-through rate: clicks ÷ impressions.")],
    ["CPC", t("Cost per click: spend ÷ clicks.")],
    ["CPM", t("Cost per thousand impressions: spend ÷ impressions × 1,000.")],
    [t("Video views"), t("Video views as reported by each platform.")],
    [t("Cost per view"), t("Spend ÷ video views.")],
    [t("Platform conversions"), t("Conversions as reported by each platform, by its own rules. Not the same as enquiries.")],
    [t("Site sessions"), t("GA4 sessions on the website. In the campaign and creative sheets, only the sessions whose utm_campaign (and utm_content) match that campaign (or creative).")],
    [t("Enquiries"), t("Website enquiry form submissions. Test records and spam are excluded.")],
    ...(data.buyerRequests || data.previousBuyerRequests
      ? [[t("Buyer requests, contact withheld"), t("Buyer requests that reached the tracker as a count with no contact. They count as enquiries, never as contacts.")] satisfies [string, string]]
      : []),
    [t("Unique contacts"), t("Distinct people behind the enquiries; someone who enquires twice counts once.")],
    [t("Qualified|count"), t("Unique contacts a reviewer marked qualified.")],
    [t("Repeat contacts"), t("Unique contacts who had already enquired before.")],
    [t("Cost per enquiry"), t("Spend ÷ enquiries attributed to the same platform or campaign.")],
    [t("Cost per qualified"), t("Spend ÷ unique qualified contacts attributed to the same platform or campaign.")],
    [t("Paid vs all sources"), t("Acquisition costs are shown by platform and campaign.")],
    [t("Historical tracker reference"), t("Historical tracker reference. Campaign targets require separate approval.")],
    [t("Enquiry rate"), t("Enquiries ÷ clicks.")],
    [t("Qualification rate"), t("Qualified contacts ÷ unique contacts.")],
    [t("Matching"), t("Enquiries and sessions are matched to a campaign by utm_campaign and to a creative by utm_content, including the tags read from the ads' own links.")],
    [t("Paid vs all sources"), t("Paid figures count only enquiries and sessions matched to a synced paid campaign. All-sources figures count every enquiry and session, including organic, direct and untagged.")],
    [t("Dates"), t("Enquiry dates use Dubai time. Advertising and GA4 days follow their source.")],
  ];
  addTable<[string, string]>(
    wb,
    names.definitions,
    [
      { header: t("Metric"), value: (r) => r[0], width: 30 },
      { header: t("How it is computed"), value: (r) => r[1], width: 110 },
    ],
    definitions,
  );

  // 1. About, filled in now that every sheet exists.
  const syncSources = [...new Set([...SYNC_SOURCES, ...Object.keys(data.lastSync)])];
  const aboutRows: [string, string][] = [
    [t("Period"), `${data.range.from} – ${data.range.to}`],
    [t("Comparison period"), `${data.previousRange.from} – ${data.previousRange.to}`],
    [t("Generated at (UTC)"), utcText(data.generatedAt)],
    [t("Language"), lang === "it" ? "Italiano" : "English"],
    [t("Currency"), cur],
    ...(data.currencies.length > 1 ? [[t("Currencies"), data.currencies.join(", ")] as [string, string]] : []),
    ...syncSources.map((s): [string, string] => {
      const at = data.lastSync[s];
      return [t("Last successful sync: {source}", { source: platformLabel(s) }), at ? utcText(at) : t("Never")];
    }),
  ];
  about.columns = [{ width: 38 }, { width: 100 }];
  const title = about.addRow([t("{brand} Tracker data export", { brand: brandName })]);
  title.font = { bold: true, size: 14 };
  about.addRow([]);
  for (const r of aboutRows) about.addRow(r).getCell(1).font = { bold: true };
  about.addRow([]);
  const notes = [t("This file contains aggregates only: no names, email addresses, phone numbers, company names or free text from enquiries.")];
  if (data.currencies.length > 1) notes.push(t("Spend comes in several currencies ({list}); totals add them as-is.", { list: data.currencies.join(", ") }));
  if (data.hasSampleData) notes.push(`${t("Sample data.")} ${t("This period includes synthetic records, so the figures are not real.")}`);
  for (const n of notes) about.addRow([n]).getCell(1).font = { italic: true };
  about.addRow([]);
  const heading = about.addRow([t("What each sheet contains")]);
  heading.font = { bold: true };
  styleHeader(heading);
  // In sheet order, after About.
  const contents = [
    t("Key figures for the period and the comparison period, with the change."),
    t("Paid figures per ad platform, with a total row."),
    t("One row per paid campaign."),
    t("One row per creative (ad), with its campaign."),
    t("One row per day, with spend per platform."),
    t("Every ad row synced from the platforms: date × platform × campaign × creative. Use this sheet for pivot tables."),
    t("Every GA4 row: date × utm_campaign × utm_source × utm_medium × utm_content."),
    t("Enquiries, unique contacts and qualified contacts by status, workflow, company size, city, organisation type, GPU, duration, role, fit, source and campaign (every source)."),
    t("How each figure is computed."),
  ];
  contents.forEach((text, i) => {
    const row = about.addRow([wb.worksheets[i + 1]?.name ?? "", text]);
    row.getCell(1).font = { bold: true };
  });
  about.getColumn(2).alignment = { wrapText: true, vertical: "top" };

  for (const ws of wb.worksheets) ws.eachRow(keepAsText);

  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out as ArrayBuffer);
}
