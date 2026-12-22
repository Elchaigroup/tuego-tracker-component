// The brands this tracker reports on. Each brand's data lives in its own Postgres schema (TUEGO in `public`,
// the others in a schema named after them), so brands never mix and every query stays the same.
// Sign-in (reviewers) is shared and always read from `public`.
//
// The brands below are built in. More are added from the brand menu ("+ Add company"): they live in
// public.companies (server/companies.ts) and join this list at run time, each with its own schema too.

export interface Brand {
  id: string;
  /** Shown in the header switcher and on reports. */
  name: string;
  /** Short label for file names and the PDF footer. */
  short: string;
  /** Postgres schema holding the brand's data. */
  schema: string;
  /** Prefix for the brand's own environment variables, e.g. CAV_GA4_PROPERTY_ID. Empty for TUEGO (the original). */
  envPrefix: string;
  /** What the brand sells and to whom, for the campaign analyst and Ask. */
  about: string;
  /** Where its enquiries come from, for the analyst's notes on how numbers are produced. */
  website: string;
  /** Logo image for the header and report cover; null uses the built-in TUEGO mark. */
  logo: string | null;
  /** False keeps the brand out of the paid 05:00 analysis (Claude API), e.g. while it has no data yet. Default true. */
  morningAnalysis?: boolean;
  /** Settings kept with an added company (Settings → Company), read before the environment, e.g. GA4_PROPERTY_ID. */
  settings?: Readonly<Record<string, string>>;
  /** Added from the brand menu, so editable in Settings; the built-in brands are set here in code. */
  added?: boolean;
}

const TRACKER_BRANDS = [
  {
    id: "tuego",
    name: "TUEGO",
    short: "tuego",
    schema: "public",
    envPrefix: "",
    about: "TUEGO, a B2B AI product sold in the UAE (HR and finance workflows), advertised on LinkedIn, Google Ads (YouTube) and Meta",
    website: "the tuego.ai form",
    logo: null,
  },
  {
    id: "cav",
    name: "Center AI Vision",
    short: "cav",
    schema: "cav",
    envPrefix: "CAV_",
    about: "Center AI Vision (CAV), AI infrastructure and GPU compute in the Middle East sold B2B (enterprises, government and AI teams), advertised on Google Ads Search and Meta",
    website: "the Center AI Vision website form",
    logo: "/brands/cav.png",
  },
  {
    id: "nfc",
    name: "NFC",
    short: "nfc",
    schema: "nfc",
    envPrefix: "NFC_",
    about: "NFC, which helps UAE dealers with unsold premium cars compare the local offer with what they could net in other markets (e.g. Saudi Arabia) and connects them with buyers who asked for that car; first pilot in the UAE, advertising on Meta and TikTok since 11 Dec 2026, enquiries from the nfcars.ai forms (dealer pilot application, buyer request)",
    website: "the NFC website forms",
    logo: "/brands/nfc.png",
  },
  {
    id: "openreal",
    name: "OpenReal",
    short: "openreal",
    schema: "openreal",
    envPrefix: "OPENREAL_",
    about: "OpenReal, an Elchai Group platform that keeps the ownership register for private-market assets (who owns what, with compliance checks built into onboarding and administration over the asset's life), sold B2B; ad platforms not set yet",
    website: "the OpenReal website forms (openreal.io)",
    logo: "/brands/openreal.png",
    // Off while OpenReal has no ad spend or enquiries, so the daily run is not paid for an empty dashboard.
    // Before OpenReal goes live: delete this line and add "openreal" to the expected lists in test/brands.test.ts.
    morningAnalysis: false,
  },
] as const satisfies readonly Brand[];

/** The HR tracker's only brand: a separate deployment with its own database (deploy/hr-elchai), so it can use `public`. */
const HR_BRANDS = [
  {
    id: "hr",
    name: "HR Elchai",
    short: "hr-elchai",
    schema: "public",
    envPrefix: "",
    about: "Elchai Group's hiring: job adverts that bring in applications from candidates, not sales leads",
    website: "Elchai Group's job application forms",
    logo: null,
  },
] as const satisfies readonly Brand[];

/** A brand's id: a built-in one, or an added company's. */
export type BrandId = string;

/** The built-in brands of this deployment. TRACKER_INSTANCE=hr makes it the HR tracker; anything else is the main tracker. */
export const BUILT_IN_BRANDS: readonly [Brand, ...Brand[]] = process.env.TRACKER_INSTANCE === "hr" ? HR_BRANDS : TRACKER_BRANDS;

// Kept on globalThis: Next.js may load this module more than once in one server process.
const store = globalThis as unknown as { __addedCompanies?: readonly Brand[] };

/** The added companies, as server/companies.ts last read them. */
export function setAddedCompanies(companies: readonly Brand[]): void {
  store.__addedCompanies = companies;
}

/** Every brand: the built-in ones, then the added companies. */
export function brands(): readonly Brand[] {
  return [...BUILT_IN_BRANDS, ...(store.__addedCompanies ?? [])];
}

export const DEFAULT_BRAND: BrandId = BUILT_IN_BRANDS[0].id;

export function isBrandId(v: unknown): v is BrandId {
  return typeof v === "string" && brands().some((b) => b.id === v);
}

export function brandById(id: string | null | undefined): Brand {
  return brands().find((b) => b.id === id) ?? BUILT_IN_BRANDS[0];
}

/** Brands the morning analysis runs for: the one named in ?brand= (even if switched off), else every brand with it on. */
export function morningAnalysisBrands(wanted: string | null): BrandId[] {
  if (isBrandId(wanted)) return [wanted];
  return brands()
    .filter((b) => b.morningAnalysis !== false)
    .map((b) => b.id);
}

/** A brand's own setting: an added company's saved value, else CAV_GA4_PROPERTY_ID for Center AI Vision, GA4_PROPERTY_ID for TUEGO. */
export function brandEnv(brand: BrandId, name: string): string {
  const b = brandById(brand);
  return (b.settings?.[name] || process.env[`${b.envPrefix}${name}`] || "").trim();
}

/** Platforms a brand leaves out of its sync and reports. None today: Center AI Vision took LinkedIn back in on 21 Dec 2026. */
const EXCLUDED_REPORT_SOURCES: Partial<Record<BrandId, readonly string[]>> = {};

export const includesReportSource = (brand: BrandId, source: string) => !EXCLUDED_REPORT_SOURCES[brand]?.includes(source);

export function reportCampaignAliases(brand: BrandId, platform: string, campaignId: string): string[] {
  return brand === "cav" && platform === "google_ads" && campaignId === "24557033648" ? ["cav_rental_search_us"] : [];
}

// NFC's 13 Dec 2026 TikTok test. These are tracker reporting IDs, not ad group or video IDs.
// The landing URLs use these utm_content values even when the ad feed returns only the IDs.
const nfcTikTokContent = new Map([
  ["1884456151216178", "a1_cullinan_15s_tt"],
  ["1884456152981602", "a2_senna_15s_tt"],
  ["1884456152435841", "a3_300sl_15s_tt"],
  ["1884456150869041", "b1_cullinan_15s_tt"],
  ["1884456152343617", "b2_senna_15s_tt"],
  ["1884456150897762", "b3_300sl_15s_tt"],
]);

export function reportCreativeAliases(brand: BrandId, platform: string, accountId: string | null, campaignId: string, creativeId: string): string[] {
  if (brand !== "nfc" || platform !== "tiktok" || accountId !== "7715735287674109972" || campaignId !== "1884452323253250") return [];
  const tag = nfcTikTokContent.get(creativeId);
  return tag ? [tag] : [];
}
