"use client";

// Anonymous counting on the careers site: where people came from, and how far they got. No cookies; what is remembered lasts
// only as long as the browser tab.

export type Tags = Record<"utm_source" | "utm_medium" | "utm_campaign" | "utm_content" | "referrer", string>;
const STORE = "elchai_careers_from";

/** The tagged link this visit came in on. Kept for the browser tab only, so it survives browsing from one job to another. */
export function visitTags(): Tags {
  const q = new URLSearchParams(window.location.search);
  const here: Tags = { utm_source: q.get("utm_source") ?? "", utm_medium: q.get("utm_medium") ?? "", utm_campaign: q.get("utm_campaign") ?? q.get("li_campaign") ?? "", utm_content: q.get("utm_content") ?? q.get("li_ad") ?? "", referrer: document.referrer };
  // An ad click without tags still carries the platform's click ID.
  if (!here.utm_source) here.utm_source = q.has("fbclid") ? "meta" : q.has("ttclid") ? "tiktok" : q.has("li_fat_id") ? "linkedin" : q.has("gclid") ? "google" : q.has("msclkid") ? "bing" : "";
  try {
    const inside = here.referrer.startsWith(window.location.origin);
    const saved = sessionStorage.getItem(STORE);
    if (!here.utm_source && saved && (inside || !here.referrer)) return JSON.parse(saved) as Tags;
    sessionStorage.setItem(STORE, JSON.stringify(here));
  } catch {
    // Storage can be blocked; the link's own tags still work.
  }
  return here;
}

/** Counts something once per browser tab: the visit itself, a job page, or starting a job's form. */
export function count(kind: "visit" | "job" | "start", tags: Tags, job = ""): void {
  const key = `${STORE}:${kind}:${kind === "visit" ? "" : job}`;
  try {
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
  } catch {
    // count it anyway
  }
  void fetch("/api/careers/visit", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, job, ...tags }) }).catch(() => {});
}
