import { z } from "zod";
import { CITIES, COMPANY_SIZES, ORG_TYPES, WORKFLOWS } from "./types";

// The wire contract the brands' sites post to POST /api/ingest/enquiries. Keep it stable: the sites depend on it.
// One form per `form` value: TUEGO's "walkthrough", Center AI Vision's "gpu_capacity", and NFC's "pilot_application"
// and "buyer_request" (sent server to server by NFC's forms service).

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
    msclkid: optionalText(500),
    referrer: optionalText(2000),
    landing_url: optionalText(2000),
  })
  .partial()
  .default({});

const envelope = {
  submission_id: z.uuid(),
  submitted_at: z.iso.datetime({ offset: true }),
  site: z.string().trim().min(1).max(200),
  attribution: attributionSchema,
  consent: z.object({ analytics: z.boolean(), marketing: z.boolean() }),
  honeypot: z.string().max(2000).nullish(),
};

/** TUEGO's "Book a walkthrough" form. */
export const walkthroughPayloadSchema = z.object({
  submission_id: envelope.submission_id,
  submitted_at: envelope.submitted_at,
  site: envelope.site,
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
  attribution: envelope.attribution,
  consent: envelope.consent,
  honeypot: envelope.honeypot,
});

/** Center AI Vision's GPU capacity request. */
export const gpuCapacityPayloadSchema = z.object({
  submission_id: envelope.submission_id,
  submitted_at: envelope.submitted_at,
  site: envelope.site,
  form: z.literal("gpu_capacity"),
  fields: z.object({
    full_name: z.string().trim().min(1).max(200),
    work_email: z.string().trim().max(320).pipe(z.email()),
    company: z.string().trim().min(1).max(200),
    org_type: z.enum(ORG_TYPES),
    gpu: z.string().trim().min(1).max(60),
    gpu_count: z.number().int().min(1).max(100000),
    duration: z.string().trim().min(1).max(60),
    /** Wanted start month, "YYYY-MM". Empty or null means not given. */
    start: z
      .string()
      .trim()
      .nullish()
      .transform((v) => (v ? v : null))
      .pipe(z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Expected YYYY-MM").nullable()),
    notes: optionalText(5000),
    phone: optionalText(50),
    role: optionalText(200),
  }),
  attribution: envelope.attribution,
  consent: envelope.consent,
  honeypot: envelope.honeypot,
});

// NFC's forms may come without a name (and the buyer request without a company): stored as "".
const optionalName = optionalText(200).transform((v) => v ?? "");
const optionalCount = (max: number) => z.number().int().min(0).max(max).nullish().transform((v) => v ?? null);

/**
 * An email given on an NFC website form, held to the rule the NFC website itself holds (`SubmitterEmail` in
 * new-nfc), so an address NFC accepted is never refused here: up to 64 characters before the @ with no space,
 * control character or `"(),:;<>[]\\`, dots only between other characters, and a domain of letters, digits and
 * hyphens. Stricter checks such as `z.email()` refuse valid addresses (`a/b@dealer.ae`, `x!y#z@dealer.ae`).
 */
// What the part before the @ never holds, exactly as new-nfc's `SubmitterEmail` says: a second @, the
// white space its pattern's `\s` matches (Unicode White_Space, which is not JavaScript's `\s`: that adds
// U+FEFF and leaves out U+0085), a control character, `"(),:;<>[]\\`, and a dot, which only goes between.
const NOT_IN_A_MAILBOX = String.raw`@\t\n\v\f\r \x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\x00-\x1f\x7f"(),:;<>[\]\\.`;
const NFC_FORM_EMAIL = new RegExp(
  `^[^${NOT_IN_A_MAILBOX}]+(?:\\.[^${NOT_IN_A_MAILBOX}]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,63}$`,
);
const nfcFormEmail = z
  .string()
  // Only what new-nfc trims (spaces and line breaks a pasted address brings), not all that `.trim()` does.
  .overwrite((v) => v.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, ""))
  .toLowerCase()
  .max(254)
  .regex(NFC_FORM_EMAIL, "Invalid email address")
  .refine((v) => v.split("@")[0]!.length <= 64, "Invalid email address");

/** NFC's dealer pilot application. */
export const pilotApplicationPayloadSchema = z.object({
  submission_id: envelope.submission_id,
  submitted_at: envelope.submitted_at,
  site: envelope.site,
  form: z.literal("pilot_application"),
  fields: z.object({
    full_name: optionalName,
    work_email: nfcFormEmail,
    company: z.string().trim().min(1).max(200),
    phone: optionalText(50),
    licence_emirate: optionalText(60),
    cars_in_stock: optionalCount(100_000),
    test_car: optionalText(200),
  }),
  attribution: envelope.attribution,
  consent: envelope.consent,
  honeypot: envelope.honeypot,
});

/** NFC's buyer request. `work_email` is the buyer's email. */
export const buyerRequestPayloadSchema = z.object({
  submission_id: envelope.submission_id,
  submitted_at: envelope.submitted_at,
  site: envelope.site,
  form: z.literal("buyer_request"),
  fields: z.object({
    full_name: optionalName,
    work_email: nfcFormEmail,
    company: optionalName,
    phone: optionalText(50),
    make_and_model: z.string().trim().min(1).max(200),
    model_year_from: optionalCount(2100),
    model_year_to: optionalCount(2100),
    maximum_mileage_km: optionalCount(2_000_000),
    spec_region: optionalText(20),
    budget_amount: z.number().positive().max(1e12).nullish().transform((v) => v ?? null),
    budget_currency: optionalText(10),
    delivery_country: optionalText(20),
  }),
  attribution: envelope.attribution,
  consent: envelope.consent,
  honeypot: envelope.honeypot,
});

export const enquiryPayloadSchema = z.discriminatedUnion("form", [
  walkthroughPayloadSchema,
  gpuCapacityPayloadSchema,
  pilotApplicationPayloadSchema,
  buyerRequestPayloadSchema,
]);

export type WalkthroughPayload = z.infer<typeof walkthroughPayloadSchema>;
export type GpuCapacityPayload = z.infer<typeof gpuCapacityPayloadSchema>;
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
