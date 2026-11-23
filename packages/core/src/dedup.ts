import type { QualificationStatus } from "./types";

/**
 * Normalise a work email to the key that identifies a contact.
 * Lower-cases and trims. For Gmail-style consumer addresses it also drops dots and "+tags",
 * so jane.doe+ads@gmail.com and janedoe@gmail.com are one contact. Corporate domains keep
 * dots (they are significant there) but still drop "+tags".
 */
const DOT_INSENSITIVE_DOMAINS = new Set(["gmail.com", "googlemail.com"]);

export function normaliseEmail(raw: string): string {
  const email = raw.trim().toLowerCase();
  const at = email.lastIndexOf("@");
  if (at <= 0) return email;
  let local = email.slice(0, at);
  let domain = email.slice(at + 1);
  if (domain === "googlemail.com") domain = "gmail.com";
  const plus = local.indexOf("+");
  if (plus > 0) local = local.slice(0, plus);
  if (DOT_INSENSITIVE_DOMAINS.has(domain)) local = local.replace(/\./g, "");
  return `${local}@${domain}`;
}

export interface EnquiryForDedup {
  contactId: string;
  status: QualificationStatus;
  isSpam: boolean;
  submittedAt: string;
}

export interface ContactRollup {
  contactId: string;
  enquiries: number;
  firstSubmittedAt: string;
  /** A contact counts as qualified when any of its non-spam enquiries is qualified. */
  qualified: boolean;
}

/** Collapse enquiries to one row per unique contact. Spam is excluded. */
export function rollupContacts(enquiries: EnquiryForDedup[]): ContactRollup[] {
  const byContact = new Map<string, ContactRollup>();
  for (const e of enquiries) {
    if (e.isSpam) continue;
    const existing = byContact.get(e.contactId);
    if (!existing) {
      byContact.set(e.contactId, {
        contactId: e.contactId,
        enquiries: 1,
        firstSubmittedAt: e.submittedAt,
        qualified: e.status === "qualified",
      });
    } else {
      existing.enquiries += 1;
      if (e.submittedAt < existing.firstSubmittedAt) existing.firstSubmittedAt = e.submittedAt;
      existing.qualified ||= e.status === "qualified";
    }
  }
  return [...byContact.values()];
}
