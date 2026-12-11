// The brands this tracker reports on. Each brand's data lives in its own Postgres schema (TUEGO in `public`,
// the others in a schema named after them), so brands never mix and every query stays the same.
// Sign-in (reviewers) is shared and always read from `public`.
//
// To add a brand: add it here, deploy (the migrate script creates its schema), then connect its ad accounts
// in Settings while that brand is selected.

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
  /** Logo image under public/ for the header and report cover; null uses the built-in TUEGO mark. */
  logo: string | null;
  /** False keeps the brand out of the paid 05:00 analysis (Claude API), e.g. while it has no data yet. Default true. */
  morningAnalysis?: boolean;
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
    about: "NFC, which helps UAE dealers with unsold premium cars compare the local offer with what they could net in other markets (e.g. Saudi Arabia) and connects them with buyers who asked for that car; in its first pilot, ad platforms not set yet",
    website: "the NFC website forms",
    logo: "/brands/nfc.png",
    // Off while NFC has no ad spend or enquiries, so the daily run is not paid for an empty dashboard.
    // Before NFC goes live: delete this line and add "nfc" to the expected lists in test/brands.test.ts. See README → Brands.
    morningAnalysis: false,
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

export type BrandId = (typeof TRACKER_BRANDS)[number]["id"] | (typeof HR_BRANDS)[number]["id"];

/** The brands of this deployment. TRACKER_INSTANCE=hr makes it the HR tracker; anything else is the main tracker. */
export const BRANDS: readonly [Brand & { id: BrandId }, ...(Brand & { id: BrandId })[]] =
  process.env.TRACKER_INSTANCE === "hr" ? HR_BRANDS : TRACKER_BRANDS;

export const DEFAULT_BRAND: BrandId = BRANDS[0].id;

export function isBrandId(v: unknown): v is BrandId {
  return typeof v === "string" && BRANDS.some((b) => b.id === v);
}

export function brandById(id: string | null | undefined): Brand {
  return BRANDS.find((b) => b.id === id) ?? BRANDS[0];
}

/** Brands the morning analysis runs for: the one named in ?brand= (even if switched off), else every brand with it on. */
export function morningAnalysisBrands(wanted: string | null): BrandId[] {
  if (isBrandId(wanted)) return [wanted];
  return BRANDS.map((b) => b.id).filter((id) => brandById(id).morningAnalysis !== false);
}

/** A brand's own setting: CAV_GA4_PROPERTY_ID for Center AI Vision, GA4_PROPERTY_ID for TUEGO. */
export function brandEnv(brand: BrandId, name: string): string {
  return (process.env[`${brandById(brand).envPrefix}${name}`] ?? "").trim();
}

/** CAV Rental reports only on its two advertising channels. */
export const includesReportSource = (brand: BrandId, source: string) => brand !== "cav" || source !== "linkedin";

export function reportCampaignAliases(brand: BrandId, platform: string, campaignId: string): string[] {
  return brand === "cav" && platform === "google_ads" && campaignId === "24557033648" ? ["cav_rental_search_us"] : [];
}
