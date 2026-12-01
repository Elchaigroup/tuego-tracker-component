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
}

export const BRANDS = [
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
    // Recruitment advertising. Its own schema, ad accounts and tags; it has no website form, replies or
    // enquiries: applications are saved in TUEGO's HR Work Floor and only counts are read from there.
    id: "recruiting",
    name: "Recruiting",
    short: "recruiting",
    schema: "recruiting",
    envPrefix: "RECRUITING_",
    about: "Elchai Group recruitment advertising for open roles",
    website: "the Elchai Careers page (applications are saved in TUEGO)",
    logo: null,
  },
] as const satisfies readonly Brand[];

export type BrandId = (typeof BRANDS)[number]["id"];

export const DEFAULT_BRAND: BrandId = "tuego";

/** Brands with enquiries, replies, the analyst and the commercial benchmark. Recruiting has none of them. */
export const COMMERCIAL_BRANDS = BRANDS.filter((b) => b.id !== "recruiting");

export function isBrandId(v: unknown): v is BrandId {
  return typeof v === "string" && BRANDS.some((b) => b.id === v);
}

export function brandById(id: string | null | undefined): Brand {
  return BRANDS.find((b) => b.id === id) ?? BRANDS[0];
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
