import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import type {
  AdPreview,
  BuyerRequestState,
  City,
  CompanySize,
  DecisionRole,
  EnquiryDetails,
  EnquiryForm,
  FollowUpState,
  JobKind,
  JobStatus,
  JobTrigger,
  PageLanguage,
  Platform,
  QualificationStatus,
  Workflow,
  WorkflowFit,
} from "@tuego/core";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "string" });
const createdAt = () => ts("created_at").notNull().defaultNow();

/** Sites allowed to post enquiries. The site key is public; CORS origins restrict browsers. */
export const sites = pgTable("sites", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  siteKey: text("site_key").notNull().unique(),
  allowedOrigins: text("allowed_origins").array().notNull().default(sql`'{}'::text[]`),
  active: boolean("active").notNull().default(true),
  createdAt: createdAt(),
});

/** One row per unique person, keyed on the normalised work email. */
export const contacts = pgTable("contacts", {
  id: uuid("id").primaryKey().defaultRandom(),
  emailNormalized: text("email_normalized").notNull().unique(),
  email: text("email").notNull(),
  fullName: text("full_name").notNull(),
  company: text("company").notNull(),
  role: text("role").notNull(),
  phone: text("phone"),
  firstSeenAt: ts("first_seen_at").notNull().defaultNow(),
  lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
  enquiryCount: integer("enquiry_count").notNull().default(0),
  isSample: boolean("is_sample").notNull().default(false),
});

export const enquiries = pgTable(
  "enquiries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    submissionId: uuid("submission_id").notNull().unique(),
    siteId: uuid("site_id").notNull().references(() => sites.id),
    siteLabel: text("site_label").notNull(),
    contactId: uuid("contact_id").notNull().references(() => contacts.id),
    form: text("form").notNull().$type<EnquiryForm>(),
    submittedAt: ts("submitted_at").notNull(),
    receivedAt: ts("received_at").notNull().defaultNow(),

    fullName: text("full_name").notNull(),
    workEmail: text("work_email").notNull(),
    company: text("company").notNull(),
    /** TUEGO's walkthrough form always sets role, city, company size and workflow; other forms may leave them null. */
    role: text("role"),
    city: text("city").$type<City>(),
    companySize: text("company_size").$type<CompanySize>(),
    workflow: text("workflow").$type<Workflow>(),
    improve: text("improve"),
    phone: text("phone"),
    /** The request on a form other than the walkthrough, e.g. Center AI Vision's GPU capacity request. Null for walkthroughs. */
    details: jsonb("details").$type<EnquiryDetails>(),

    utmSource: text("utm_source"),
    utmMedium: text("utm_medium"),
    utmCampaign: text("utm_campaign"),
    utmContent: text("utm_content"),
    utmTerm: text("utm_term"),
    liFatId: text("li_fat_id"),
    gclid: text("gclid"),
    fbclid: text("fbclid"),
    msclkid: text("msclkid"),
    referrer: text("referrer"),
    landingUrl: text("landing_url"),

    consentAnalytics: boolean("consent_analytics").notNull(),
    consentMarketing: boolean("consent_marketing").notNull(),
    isSpam: boolean("is_spam").notNull().default(false),
    /** Automatically detected or manually marked test record, excluded from reporting. */
    isTest: boolean("is_test").notNull().default(false),
    /** The browser Origin header, when there was one. */
    origin: text("origin"),
    /** The contact already existed when this enquiry arrived. Returned to the site as `duplicate`. */
    repeatContact: boolean("repeat_contact").notNull().default(false),
    ipHash: text("ip_hash"),
    userAgent: text("user_agent"),

    reviewer: text("reviewer"),
    status: text("status").notNull().default("new").$type<QualificationStatus>(),
    reason: text("reason"),
    salesConversationHeld: boolean("sales_conversation_held").notNull().default(false),
    walkthroughHeld: boolean("walkthrough_held").notNull().default(false),
    agreedNextStep: text("agreed_next_step"),
    decisionRole: text("decision_role").notNull().default("unknown").$type<DecisionRole>(),
    workflowFit: text("workflow_fit").notNull().default("unknown").$type<WorkflowFit>(),
    /** A brand's answered checklist (NFC's), "yes" or "no" per point in order, comma-separated; "" for a point not answered. */
    checklistAnswers: text("checklist_answers"),
    reviewedAt: ts("reviewed_at"),
    updatedAt: ts("updated_at").notNull().defaultNow(),
    isSample: boolean("is_sample").notNull().default(false),

    /** The team's follow-up with the lead (Enquiry → Follow-up). Who and when are stamped on each change. */
    followUp: text("follow_up").notNull().default("open").$type<FollowUpState>(),
    followUpNote: text("follow_up_note"),
    contactedAt: ts("contacted_at"),
    contactedBy: text("contacted_by"),
    completedAt: ts("completed_at"),
    completedBy: text("completed_by"),

    /** Set when the team's mail system reports it has emailed the client (POST /api/v1/enquiries/{id}/replied). */
    repliedAt: ts("replied_at"),
    repliedBy: text("replied_by"),
  },
  (t) => [
    index("enquiries_submitted_at_idx").on(t.submittedAt),
    index("enquiries_contact_idx").on(t.contactId),
    index("enquiries_utm_campaign_idx").on(t.utmCampaign),
    index("enquiries_status_idx").on(t.status),
    index("enquiries_follow_up_idx").on(t.followUp),
  ],
);

/**
 * NFC's minimum record of a buyer request (`buyer_request_count`, docs/ingest-contract.md): when, in which page
 * language, its state on the platform, the four UTMs and the platform's test flag. Deliberately no contact, name,
 * email, phone, company, car or other text the buyer wrote, and not an enquiry: it is never listed, never a contact,
 * never in the team API, and only counted in reports.
 */
export const reportingRecords = pgTable(
  "reporting_records",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    siteId: uuid("site_id").notNull().references(() => sites.id),
    /** The platform's id of the request. Unique per site, so one site's key can neither see nor change another's. */
    submissionId: uuid("submission_id").notNull(),
    form: text("form").notNull().$type<"buyer_request_count">(),
    submittedAt: ts("submitted_at").notNull(),
    pageLanguage: text("page_language").notNull().$type<PageLanguage>(),
    /** The request's state on the platform; the only value a later delivery may change. */
    status: text("status").notNull().$type<BuyerRequestState>(),
    utmSource: text("utm_source"),
    utmMedium: text("utm_medium"),
    utmCampaign: text("utm_campaign"),
    utmContent: text("utm_content"),
    isTest: boolean("is_test").notNull(),
    createdAt: createdAt(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    unique("reporting_records_site_submission_key").on(t.siteId, t.submissionId),
    index("reporting_records_submitted_at_idx").on(t.submittedAt),
    check("reporting_records_form_valid", sql`${t.form} = 'buyer_request_count'`),
    check("reporting_records_page_language_valid", sql`${t.pageLanguage} in ('en', 'ar', 'it')`),
    check("reporting_records_status_valid", sql`${t.status} in ('waiting', 'approved', 'rejected')`),
    check(
      "reporting_records_utm_length_valid",
      sql`coalesce(length(${t.utmSource}), 0) <= 200 and coalesce(length(${t.utmMedium}), 0) <= 200 and coalesce(length(${t.utmCampaign}), 0) <= 200 and coalesce(length(${t.utmContent}), 0) <= 200`,
    ),
  ],
);

/** Keys for the team API (/api/v1). Only a SHA-256 hash is stored; the key itself is shown once, when it is created. */
export const apiKeys = pgTable("api_keys", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  keyHash: text("key_hash").notNull().unique(),
  /** First characters of the key, so people can tell keys apart. */
  keyPrefix: text("key_prefix").notNull(),
  createdBy: text("created_by").notNull(),
  createdAt: createdAt(),
  lastUsedAt: ts("last_used_at"),
  revokedAt: ts("revoked_at"),
});

/** One administrator-managed signature per brand schema, shared by all reply topics. */
export const replySignatures = pgTable("reply_signatures", {
  id: text("id").primaryKey(),
  html: text("html").notNull(),
  text: text("text").notNull(),
  updatedBy: text("updated_by"),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

/** What the team replies to a client, by topic or "default". Placeholders are filled per enquiry. */
export const replyTemplates = pgTable("reply_templates", {
  topic: text("topic").primaryKey(),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  updatedBy: text("updated_by"),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

/** Who changed what and when. */
export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    at: ts("at").notNull().defaultNow(),
    actor: text("actor").notNull(),
    entity: text("entity").notNull(),
    entityId: text("entity_id").notNull(),
    field: text("field").notNull(),
    fromValue: jsonb("from_value"),
    toValue: jsonb("to_value"),
  },
  (t) => [index("audit_entity_idx").on(t.entity, t.entityId)],
);

/** The sign-in allowlist. */
export const reviewers = pgTable("reviewers", {
  email: text("email").primaryKey(),
  name: text("name"),
  role: text("role").notNull().default("reviewer").$type<"admin" | "reviewer">(),
  active: boolean("active").notNull().default(true),
  addedBy: text("added_by"),
  addedAt: ts("added_at").notNull().defaultNow(),
  lastSignInAt: ts("last_sign_in_at"),
});

/** One OAuth connection per platform. Tokens are AES-256-GCM encrypted. */
export const platformConnections = pgTable("platform_connections", {
  platform: text("platform").primaryKey().$type<Platform>(),
  accountId: text("account_id"),
  accountName: text("account_name"),
  currency: text("currency"),
  availableAccounts: jsonb("available_accounts").$type<{ id: string; name: string; currency?: string | null }[]>(),
  accessTokenEnc: text("access_token_enc"),
  refreshTokenEnc: text("refresh_token_enc"),
  tokenExpiresAt: ts("token_expires_at"),
  refreshTokenExpiresAt: ts("refresh_token_expires_at"),
  scope: text("scope"),
  connectedBy: text("connected_by"),
  connectedAt: ts("connected_at"),
  lastError: text("last_error"),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const adCampaigns = pgTable(
  "ad_campaigns",
  {
    platform: text("platform").notNull().$type<Platform>(),
    id: text("id").notNull(),
    name: text("name").notNull(),
    status: text("status"),
    /** Explicit utm_campaign tag set in Settings. Wins over everything else. */
    utmCampaign: text("utm_campaign"),
    /** utm_campaign values read from the campaign's ads at each sync. Matching tries these after the explicit tag, then the ID and name. */
    detectedUtmCampaign: text("detected_utm_campaign").array(),
    /** When the campaign started or was created on the platform, when the platform gives it. */
    startedAt: ts("started_at"),
    /** When a sync first saw the campaign. */
    firstSeenAt: ts("first_seen_at").notNull().defaultNow(),
    isSample: boolean("is_sample").notNull().default(false),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.platform, t.id] })],
);

export const adCreatives = pgTable(
  "ad_creatives",
  {
    platform: text("platform").notNull().$type<Platform>(),
    id: text("id").notNull(),
    campaignId: text("campaign_id").notNull(),
    name: text("name"),
    /** Explicit utm_content tag. Matching also tries the creative ID and name. */
    utmContent: text("utm_content"),
    /** utm_content values read from the ad's landing URL at each sync. */
    detectedUtmContent: text("detected_utm_content").array(),
    /** Thumbnail and links to see the ad (YouTube video, Meta preview and posts, LinkedIn post), refreshed at each sync. */
    preview: jsonb("preview").$type<AdPreview>(),
    /** The ad's own status on the platform. REMOVED when the platform stopped returning it (archived or deleted). */
    status: text("status"),
    /** When the ad was published or created on the platform (Microsoft: its ad group's start date), when the platform gives it. */
    startedAt: ts("started_at"),
    /** When a sync first saw the ad. */
    firstSeenAt: ts("first_seen_at").notNull().defaultNow(),
    isSample: boolean("is_sample").notNull().default(false),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.platform, t.id] })],
);

/** Daily performance per creative. creative_id is '' for campaign-level rows. */
export const adInsightsDaily = pgTable(
  "ad_insights_daily",
  {
    platform: text("platform").notNull().$type<Platform>(),
    date: date("date", { mode: "string" }).notNull(),
    campaignId: text("campaign_id").notNull(),
    creativeId: text("creative_id").notNull().default(""),
    spend: numeric("spend", { precision: 14, scale: 2, mode: "number" }).notNull().default(0),
    currency: text("currency").notNull().default("USD"),
    impressions: integer("impressions").notNull().default(0),
    clicks: integer("clicks").notNull().default(0),
    outboundClicks: integer("outbound_clicks"),
    landingPageViews: integer("landing_page_views"),
    videoViews: integer("video_views").notNull().default(0),
    conversions: numeric("conversions", { precision: 14, scale: 2, mode: "number" }).notNull().default(0),
    metaWebsiteRegistrations: integer("meta_website_registrations"),
    jobId: uuid("job_id"),
    isSample: boolean("is_sample").notNull().default(false),
    syncedAt: ts("synced_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.platform, t.date, t.campaignId, t.creativeId] })],
);

/** Daily GA4 sessions by utm campaign / source / medium / content. Blank dimensions are stored as ''. */
export const siteTrafficDaily = pgTable(
  "site_traffic_daily",
  {
    source: text("source").notNull().default("ga4"),
    propertyId: text("property_id").notNull(),
    date: date("date", { mode: "string" }).notNull(),
    utmCampaign: text("utm_campaign").notNull().default(""),
    utmSource: text("utm_source").notNull().default(""),
    utmMedium: text("utm_medium").notNull().default(""),
    utmContent: text("utm_content").notNull().default(""),
    sessions: integer("sessions").notNull().default(0),
    engagedSessions: integer("engaged_sessions").notNull().default(0),
    totalUsers: integer("total_users").notNull().default(0),
    keyEvents: numeric("key_events", { precision: 14, scale: 2, mode: "number" }).notNull().default(0),
    jobId: uuid("job_id"),
    isSample: boolean("is_sample").notNull().default(false),
    syncedAt: ts("synced_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.propertyId, t.date, t.utmCampaign, t.utmSource, t.utmMedium, t.utmContent] })],
);

/**
 * Every sync or report run. Phase one: platform_sync jobs from Vercel Cron or "Sync now".
 * Phase two: a scheduler inserts queued jobs with scheduled_for and a natural-language `instruction`.
 */
export const jobs = pgTable(
  "jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: text("kind").notNull().$type<JobKind>(),
    status: text("status").notNull().default("queued").$type<JobStatus>(),
    trigger: text("trigger").notNull().$type<JobTrigger>(),
    params: jsonb("params"),
    result: jsonb("result"),
    error: text("error"),
    /** Reserved for phase two: the plain-language request this job came from. */
    instruction: text("instruction"),
    scheduledFor: ts("scheduled_for"),
    startedAt: ts("started_at"),
    finishedAt: ts("finished_at"),
    createdBy: text("created_by"),
    createdAt: createdAt(),
  },
  (t) => [index("jobs_kind_created_idx").on(t.kind, t.createdAt)],
);

/** Fixed-window counters for the ingest rate limit. */
export const rateLimits = pgTable(
  "rate_limits",
  {
    key: text("key").notNull(),
    windowStart: ts("window_start").notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.key, t.windowStart] })],
);

/**
 * One run of the campaign analyst: the Analyst agent's report on a period and the Critic's review of it.
 * Holds aggregates and model output only, never personal data.
 */
export const agentRuns = pgTable(
  "agent_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    status: text("status").notNull().default("running").$type<"running" | "succeeded" | "failed">(),
    trigger: text("trigger").notNull().$type<"manual" | "cron">(),
    rangeFrom: date("range_from", { mode: "string" }).notNull(),
    rangeTo: date("range_to", { mode: "string" }).notNull(),
    lang: text("lang").notNull().default("en"),
    model: text("model").notNull(),
    /** AnalystReport (see server/agent/analyst.ts). */
    report: jsonb("report"),
    /** CriticReview. */
    review: jsonb("review"),
    /** The report and review in the other languages, keyed by locale: { it: { report, review } }. `lang` is the original. */
    translations: jsonb("translations").$type<Record<string, { report: unknown; review: unknown }>>(),
    /** Tool calls the agents made, for the audit trail. */
    steps: jsonb("steps"),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    error: text("error"),
    createdBy: text("created_by"),
    createdAt: createdAt(),
    finishedAt: ts("finished_at"),
  },
  (t) => [index("agent_runs_started_idx").on(t.createdAt)],
);

/** A question someone asked about the numbers, and the answer the agent worked out from the data. */
export const agentQuestions = pgTable(
  "agent_questions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    question: text("question").notNull(),
    answer: text("answer"),
    /** The question and answer in the other languages, keyed by locale: { it: { question, answer } }. `lang` is the original. */
    translations: jsonb("translations").$type<Record<string, { question: string; answer: string }>>(),
    status: text("status").notNull().default("running").$type<"running" | "succeeded" | "failed">(),
    lang: text("lang").notNull().default("en"),
    rangeFrom: date("range_from", { mode: "string" }),
    rangeTo: date("range_to", { mode: "string" }),
    model: text("model").notNull(),
    steps: jsonb("steps"),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    error: text("error"),
    askedBy: text("asked_by"),
    createdAt: createdAt(),
    finishedAt: ts("finished_at"),
  },
  (t) => [index("agent_questions_created_idx").on(t.createdAt)],
);

/** What a lead came with from one origin: the four UTMs of a line-2 application, and how many leads came that way. */
export interface SalesLineOrigin {
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  utmContent: string;
  leads: number;
}

/**
 * One NFC Sales line (a TUEGO outreach) on one day, as TUEGO pulls it from TUEGO's numbers endpoint
 * (docs/ingest-contract.md, "NFC Sales lines"). Counts only, never a dealer's name, email or words. Read by the
 * Sales page of the NFC brand. Re-pulling a day replaces its row.
 */
export const salesLineDays = pgTable(
  "sales_line_days",
  {
    /** The organisation's own day, in its time zone. */
    date: date("date", { mode: "string" }).notNull(),
    /** TUEGO's outreach id: the line's identity. */
    outreachId: text("outreach_id").notNull(),
    outreachName: text("outreach_name").notNull(),
    /** Display order: n for a line named "NFC n · …"; null sorts after them, by name. */
    lineOrder: integer("line_order"),
    leads: integer("leads").notNull().default(0),
    drafts: integer("drafts").notNull().default(0),
    /** First emails a person sent from the drafts. */
    sent: integer("sent").notNull().default(0),
    /** Leads that first replied that day, by how the reply was sorted ("unsorted" when not sorted yet). */
    replies: jsonb("replies").notNull().default({}).$type<Record<string, number>>(),
    /** The leads' line of origin: their UTMs, where the lead came with them (line 2 applications). */
    origins: jsonb("origins").notNull().default([]).$type<SalesLineOrigin[]>(),
    /** Dealers qualified that day against NFC's criteria. */
    qualified: integer("qualified").notNull().default(0),
    /** Walkthroughs held that day. */
    walkthroughs: integer("walkthroughs").notNull().default(0),
    /** Business verifications started that day. */
    verifications: integer("verifications").notNull().default(0),
    /** Apollo credits the line spent that day. */
    credits: integer("credits").notNull().default(0),
    isSample: boolean("is_sample").notNull().default(false),
    receivedAt: ts("received_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.date, t.outreachId] })],
);
