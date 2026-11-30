import { z } from "zod";
import { CITIES, COMPANY_SIZES, WORKFLOWS } from "./types";

// The wire contract the marketing site posts to POST /api/ingest/enquiries. Keep it stable: the site depends on it.

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));

export const attributionSchema = z
  .object({
    utm_source: optionalText(200),
    utm_medium: optionalText(200),
    utm_campaign: optionalText(200),
    utm_content: optionalText(200),
    utm_term: optionalText(200),
    li_fat_id: optionalText(500),
    gclid: optionalText(500),
    fbclid: optionalText(500),
    referrer: optionalText(2000),
    landing_url: optionalText(2000),
  })
  .partial()
  .default({});

export const enquiryPayloadSchema = z.object({
  submission_id: z.uuid(),
  submitted_at: z.iso.datetime({ offset: true }),
  site: z.string().trim().min(1).max(200),
  form: z.literal("walkthrough"),
  fields: z.object({
    full_name: z.string().trim().min(1).max(200),
    work_email: z.string().trim().max(320).pipe(z.email()),
    company: z.string().trim().min(1).max(200),
    role: z.string().trim().min(1).max(200),
    city: z.enum(CITIES),
    company_size: z.enum(COMPANY_SIZES),
    workflow: z.enum(WORKFLOWS),
    improve: optionalText(5000),
    phone: optionalText(50),
  }),
  attribution: attributionSchema,
  consent: z.object({ analytics: z.boolean(), marketing: z.boolean() }),
  honeypot: z.string().max(2000).nullish(),
});

export type EnquiryPayload = z.infer<typeof enquiryPayloadSchema>;

export interface IngestResponse {
  submission_id: string;
  contact_id: string;
  duplicate: boolean;
  /**
   * The tracker classed this submission as a test (preview origin, test email domain, "QA test" name, or marked by a
   * reviewer). The site must not send advertising conversions (Meta Lead, Google Ads) for it.
   */
  test: boolean;
}

/** A filled honeypot field means a bot. The submission is accepted silently and flagged as spam. */
export function isHoneypotFilled(payload: Pick<EnquiryPayload, "honeypot">): boolean {
  return typeof payload.honeypot === "string" && payload.honeypot.trim().length > 0;
}

/** Domains reserved for testing (RFC 2606 / 6761): no real person has a mailbox there. */
const TEST_EMAIL_DOMAIN = /@(?:[a-z0-9-]+\.)*(?:example\.(?:com|net|org)|example|test|invalid|localhost)$/i;
/** Names and companies QA runs use, e.g. "TUEGO QA Test". */
const TEST_LABEL = /\bqa[\s_-]*test\b|^\s*test\s*$/i;

/**
 * A submission made by a person testing the form, not a prospect: a reserved test email domain,
 * or "QA test" (or just "test") as the name or company. Stored but kept out of reports, like preview-site traffic.
 */
export function looksLikeTestSubmission(fields: { work_email: string; full_name?: string | null; company?: string | null }): boolean {
  if (TEST_EMAIL_DOMAIN.test(fields.work_email.trim())) return true;
  return [fields.full_name, fields.company].some((v) => typeof v === "string" && TEST_LABEL.test(v));
}
