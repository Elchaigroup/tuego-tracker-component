import { customType, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { ApplicantStatus, JobStatus, PayType, Source } from "@/lib/hr";

// Tables of the HR tracker only (drizzle-hr/*.sql). Kept out of schema.ts so the main tracker's migrations never create them.

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "string" });
const bytea = customType<{ data: Buffer; driverData: Uint8Array }>({
  dataType: () => "bytea",
  fromDriver: (v) => Buffer.from(v),
});

export const hrJobs = pgTable("hr_jobs", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull(),
  title: text("title").notNull(),
  department: text("department").notNull().default(""),
  location: text("location").notNull().default(""),
  employmentType: text("employment_type").notNull().default(""),
  workplace: text("workplace").notNull().default(""),
  salary: text("salary").notNull().default(""),
  payType: text("pay_type").notNull().default("paid").$type<PayType>(),
  summary: text("summary").notNull().default(""),
  description: text("description").notNull().default(""),
  requirements: text("requirements").notNull().default(""),
  questions: text("questions").array().notNull().default([]),
  status: text("status").notNull().default("draft").$type<JobStatus>(),
  /** Ad campaigns for this job, as "platform:id". */
  campaigns: text("campaigns").array().notNull().default([]),
  publishedAt: ts("published_at"),
  createdBy: text("created_by"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const hrApplicants = pgTable("hr_applicants", {
  id: uuid("id").primaryKey().defaultRandom(),
  submissionId: uuid("submission_id").notNull(),
  jobId: uuid("job_id").notNull().references(() => hrJobs.id),
  fullName: text("full_name").notNull(),
  email: text("email").notNull(),
  phone: text("phone").notNull(),
  city: text("city").notNull().default(""),
  experience: text("experience").notNull().default(""),
  visaStatus: text("visa_status").notNull().default(""),
  noticePeriod: text("notice_period").notNull().default(""),
  expectedSalary: text("expected_salary").notNull().default(""),
  heardFrom: text("heard_from").notNull().default(""),
  answers: jsonb("answers").notNull().default([]).$type<{ q: string; a: string }[]>(),
  source: text("source").notNull().default("direct").$type<Source>(),
  utmSource: text("utm_source").notNull().default(""),
  utmMedium: text("utm_medium").notNull().default(""),
  utmCampaign: text("utm_campaign").notNull().default(""),
  utmContent: text("utm_content").notNull().default(""),
  referrer: text("referrer").notNull().default(""),
  status: text("status").notNull().default("new").$type<ApplicantStatus>(),
  consentAt: ts("consent_at").notNull(),
  /** The job's pay when they applied, and when they accepted it (unpaid and allowance-only jobs). */
  payType: text("pay_type").notNull().default("paid").$type<PayType>(),
  payAcceptedAt: ts("pay_accepted_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const hrCvs = pgTable("hr_cvs", {
  applicantId: uuid("applicant_id").primaryKey().references(() => hrApplicants.id, { onDelete: "cascade" }),
  fileName: text("file_name").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  data: bytea("data").notNull(),
});

export const hrEvents = pgTable("hr_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  applicantId: uuid("applicant_id").notNull().references(() => hrApplicants.id, { onDelete: "cascade" }),
  actor: text("actor").notNull(),
  kind: text("kind").notNull().$type<"status" | "note">(),
  fromValue: text("from_value"),
  toValue: text("to_value"),
  note: text("note"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const hrVisits = pgTable("hr_visits", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** Null when someone arrived on a page that is not about one job. */
  jobId: uuid("job_id").references(() => hrJobs.id, { onDelete: "cascade" }),
  kind: text("kind").notNull().default("job").$type<"visit" | "job" | "start">(),
  source: text("source").notNull().$type<Source>(),
  utmCampaign: text("utm_campaign").notNull().default(""),
  utmContent: text("utm_content").notNull().default(""),
  createdAt: ts("created_at").notNull().defaultNow(),
});
