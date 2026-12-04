// Domain types shared by every part of the tracker. No UI, no database, no framework.

export const CITIES = ["dubai", "abu_dhabi", "other"] as const;
export type City = (typeof CITIES)[number];

export const COMPANY_SIZES = ["1-50", "51-200", "201-500", "501+"] as const;
export type CompanySize = (typeof COMPANY_SIZES)[number];

export const WORKFLOWS = ["hr_hiring", "technology_ai", "operations", "risk_governance", "other"] as const;
export type Workflow = (typeof WORKFLOWS)[number];

/** The forms that post enquiries: TUEGO's "Book a walkthrough" and Center AI Vision's GPU capacity request. */
export const ENQUIRY_FORMS = ["walkthrough", "gpu_capacity"] as const;
export type EnquiryForm = (typeof ENQUIRY_FORMS)[number];

/** Who is asking for GPU capacity (Center AI Vision form). */
export const ORG_TYPES = ["university", "research_lab", "company", "other"] as const;
export type OrgType = (typeof ORG_TYPES)[number];

/** What a GPU capacity request asks for. Stored as `details` on the enquiry; null on walkthroughs. */
export interface GpuCapacityDetails {
  org_type: OrgType;
  /** GPU model as the visitor chose it, e.g. "H100", "H200", "Not sure yet". */
  gpu: string;
  gpu_count: number;
  /** e.g. "1–3 months". */
  duration: string;
  /** Wanted start month, "YYYY-MM", or null. */
  start: string | null;
  notes: string | null;
}

export type EnquiryDetails = GpuCapacityDetails;

/** One line for a GPU capacity request: "100 × H200 · 1–3 months · from 2027-01". */
export function formatGpuRequest(d: Pick<GpuCapacityDetails, "gpu" | "gpu_count" | "duration" | "start">, fromWord = "from"): string {
  return [`${d.gpu_count} × ${d.gpu}`, d.duration, d.start ? `${fromWord} ${d.start}` : null].filter(Boolean).join(" · ");
}

export const QUALIFICATION_STATUSES = ["new", "qualified", "not_qualified"] as const;
export type QualificationStatus = (typeof QUALIFICATION_STATUSES)[number];

/** Where the team is with a lead after the enquiry: not contacted yet, contacted, or completed (handled). */
export const FOLLOW_UP_STATES = ["open", "contacted", "completed"] as const;
export type FollowUpState = (typeof FOLLOW_UP_STATES)[number];

export const PLATFORMS = ["linkedin", "google_ads", "meta", "microsoft_ads", "tiktok"] as const;
export type Platform = (typeof PLATFORMS)[number];

export const LABELS = {
  city: { dubai: "Dubai", abu_dhabi: "Abu Dhabi", other: "Other" } satisfies Record<City, string>,
  workflow: {
    hr_hiring: "HR & hiring",
    technology_ai: "Technology & AI",
    operations: "Operations",
    risk_governance: "Risk & governance",
    other: "Other",
  } satisfies Record<Workflow, string>,
  orgType: { university: "University", research_lab: "Research lab", company: "Company", other: "Other" } satisfies Record<OrgType, string>,
  status: { new: "New", qualified: "Qualified", not_qualified: "Not qualified" } satisfies Record<QualificationStatus, string>,
  followUp: { open: "Not contacted", contacted: "Contacted", completed: "Completed" } satisfies Record<FollowUpState, string>,
  platform: { linkedin: "LinkedIn", google_ads: "Google Ads", meta: "Meta", microsoft_ads: "Microsoft Advertising", tiktok: "TikTok" } satisfies Record<Platform, string>,
  decisionRole: {
    decision_maker: "Decision maker",
    influencer: "Influencer",
    end_user: "End user",
    unknown: "Not yet known",
  } satisfies Record<DecisionRole, string>,
  workflowFit: { fits: "Fits TUEGO", partial: "Partial fit", no_fit: "Does not fit", unknown: "Not yet assessed" } satisfies Record<WorkflowFit, string>,
} as const;

export interface Attribution {
  utm_source?: string | null;
  utm_medium?: string | null;
  utm_campaign?: string | null;
  utm_content?: string | null;
  utm_term?: string | null;
  li_fat_id?: string | null;
  gclid?: string | null;
  fbclid?: string | null;
  msclkid?: string | null;
  referrer?: string | null;
  landing_url?: string | null;
}

export interface Contact {
  id: string;
  email: string; // normalised work email, the dedup key
  fullName: string;
  company: string;
  role: string;
  phone?: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  enquiryCount: number;
}

export const DECISION_ROLES = ["decision_maker", "influencer", "end_user", "unknown"] as const;
export type DecisionRole = (typeof DECISION_ROLES)[number];

export const WORKFLOW_FITS = ["fits", "partial", "no_fit", "unknown"] as const;
export type WorkflowFit = (typeof WORKFLOW_FITS)[number];

/** The fields a reviewer fills in. City and company size come from the form; the reviewer checks them. */
export interface Review {
  reviewer: string | null;
  status: QualificationStatus;
  reason: string | null;
  salesConversationHeld: boolean;
  walkthroughHeld?: boolean;
  agreedNextStep: string | null;
  /** The contact's role in the buying decision. */
  decisionRole: DecisionRole;
  /** Whether the workflow they described fits TUEGO. */
  workflowFit: WorkflowFit;
  reviewedAt?: string | null;
}

export interface Enquiry {
  id: string;
  submissionId: string;
  contactId: string;
  submittedAt: string;
  receivedAt: string;
  site: string;
  form: EnquiryForm;
  fullName: string;
  workEmail: string;
  company: string;
  /** Always set on walkthroughs; optional on other forms. */
  role: string | null;
  /** TUEGO walkthrough fields; null on other forms. */
  city: City | null;
  companySize: CompanySize | null;
  workflow: Workflow | null;
  /** The GPU capacity request (Center AI Vision); null on walkthroughs. */
  details?: EnquiryDetails | null;
  improve?: string | null;
  phone?: string | null;
  attribution: Attribution;
  consentAnalytics: boolean;
  consentMarketing: boolean;
  isSpam: boolean;
  /** True when the contact already existed when this enquiry arrived (a repeat submission). */
  repeatContact: boolean;
  review: Review;
  sample?: boolean;
  /** An automatic or manual test record, excluded from reporting. */
  test?: boolean;
  origin?: string | null;
  /** The team's follow-up with the lead. */
  followUp?: FollowUp;
}

export interface FollowUp {
  state: FollowUpState;
  note: string | null;
  /** When and by whom the lead was first marked contacted (also set when it goes straight to completed). */
  contactedAt: string | null;
  contactedBy: string | null;
  completedAt: string | null;
  completedBy: string | null;
}

/** Where to see an ad: a thumbnail and links to the video, post or platform preview. Read from the platform at each sync. */
export interface AdPreview {
  /** Small image of the ad (YouTube or Meta thumbnail). Meta's URLs expire, so they are refreshed at every sync. */
  thumbnailUrl?: string | null;
  links: { kind: AdPreviewKind; url: string }[];
}
export type AdPreviewKind = "video" | "preview" | "facebook" | "instagram" | "linkedin" | "manage";

export interface AuditEntry {
  id: string;
  at: string;
  actor: string;
  entity: string;
  entityId: string;
  field: string;
  from: unknown;
  to: unknown;
}

/** One day of platform performance for one creative (or campaign, when creativeId is null). */
export interface DailyInsight {
  platform: Platform;
  date: string; // YYYY-MM-DD
  campaignId: string;
  campaignName: string;
  creativeId: string | null;
  creativeName?: string | null;
  spend: number; // in account currency, major units
  currency: string;
  impressions: number;
  clicks: number;
  outboundClicks?: number | null;
  landingPageViews?: number | null;
  /** Video views as the platform defines them (LinkedIn video views, Google TrueView views, Meta 3-second views). */
  videoViews: number;
  conversions: number;
  /** Canonical Meta website CompleteRegistration, separately from the account conversion metric. */
  metaWebsiteRegistrations?: number | null;
}

export interface DateRange {
  from: string; // YYYY-MM-DD inclusive
  to: string; // YYYY-MM-DD inclusive
}
