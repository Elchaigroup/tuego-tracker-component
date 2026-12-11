// The HR tracker (TRACKER_INSTANCE=hr): jobs, the public careers pages, and applicants. No server-only imports: client
// components use these names too.

export const isHr = () => process.env.TRACKER_INSTANCE === "hr";

/** Public address of the careers site, no trailing slash. Change CAREERS_URL when the real domain is ready. */
export const careersUrl = () => (process.env.CAREERS_URL ?? process.env.APP_URL ?? "http://localhost:3210").replace(/\/$/, "");

export const JOB_STATUSES = ["draft", "open", "paused", "closed"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];
export const JOB_STATUS_LABEL: Record<JobStatus, string> = { draft: "Draft", open: "Live", paused: "Paused", closed: "Closed" };

export const APPLICANT_STATUSES = ["new", "shortlisted", "interview", "offer", "hired", "rejected"] as const;
export type ApplicantStatus = (typeof APPLICANT_STATUSES)[number];
export const APPLICANT_STATUS_LABEL: Record<ApplicantStatus, string> = {
  new: "New", shortlisted: "Shortlisted", interview: "Interview", offer: "Offer", hired: "Hired", rejected: "Rejected",
};
/** Statuses that count as "shortlisted or further" in the results. */
export const PROGRESSED: readonly ApplicantStatus[] = ["shortlisted", "interview", "offer", "hired"];

export const SOURCES = ["meta", "tiktok", "linkedin", "google", "bing", "indeed", "whatsapp", "other", "direct"] as const;
export type Source = (typeof SOURCES)[number];
export const SOURCE_LABEL: Record<Source, string> = {
  meta: "Meta", tiktok: "TikTok", linkedin: "LinkedIn", google: "Google", bing: "Microsoft", indeed: "Indeed", whatsapp: "WhatsApp", other: "Other", direct: "Direct",
};
/** Ad platform in the tracker -> applicant source. */
export const PLATFORM_SOURCE: Record<string, Source> = { meta: "meta", tiktok: "tiktok", linkedin: "linkedin", google_ads: "google", microsoft_ads: "bing" };

const SOURCE_PATTERNS: [Source, RegExp][] = [
  ["meta", /facebook|instagram|^(meta|fb|ig|an|msg)$/],
  ["tiktok", /tiktok/],
  ["linkedin", /linkedin|^lnkd/],
  ["google", /google|youtube|^adwords$/],
  ["bing", /bing|microsoft/],
  ["indeed", /indeed/],
  ["whatsapp", /whatsapp|^wa\.me$/],
];
const matchSource = (v: string) => SOURCE_PATTERNS.find(([, re]) => re.test(v))?.[0];

export interface Attribution {
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  utmContent: string;
  referrer: string;
}

/** A tag value, or "" when the ad platform left its placeholder unfilled ({{ad.id}}, __CID__), as in a link pasted into an ordinary post. */
export const cleanTag = (v: unknown) => {
  const s = typeof v === "string" ? v.trim().slice(0, 200) : "";
  return /^(\{\{?.*\}\}?|__.*__)$/.test(s) ? "" : s;
};

/** Where a visit came from: its utm_source, else the site that linked here, else "direct". */
export function sourceOf(a: Pick<Attribution, "utmSource" | "referrer">, ownHosts: string[] = []): Source {
  const utm = a.utmSource.trim().toLowerCase();
  if (utm) return matchSource(utm) ?? "other";
  let host: string;
  try {
    host = new URL(a.referrer).hostname.replace(/^www\./, "");
  } catch {
    return "direct";
  }
  if (!host || ownHosts.includes(host)) return "direct";
  return matchSource(host) ?? "other";
}

/**
 * LinkedIn fills in codes only from Campaign Manager's URL tracking parameters, never inside an ad's own link. What LinkedIn's
 * API (and so this tracker) calls a campaign and a creative, Campaign Manager calls an ad set and an ad. The names are our own,
 * so setting this for the whole account doesn't disturb the utm tags of other LinkedIn ads.
 */
export const LINKEDIN_PARAMS = "li_campaign={{AD_SET_ID}}&li_ad={{AD_ID}}";

/** The links to paste into each platform's ad or post. Placeholders are filled in by the ad platform, so every ad is told apart. */
export function trackingLinks(slug: string): { source: Source; label: string; hint: string; url: string }[] {
  const base = `${careersUrl()}/roles/${slug}`;
  const ad = (s: string, campaign: string, content: string) => `${base}?utm_source=${s}&utm_medium=paid&utm_campaign=${campaign}&utm_content=${content}`;
  const post = (s: string) => `${base}?utm_source=${s}&utm_medium=post`;
  return [
    { source: "meta", label: "Meta ad", hint: "Facebook and Instagram ads", url: ad("meta", "{{campaign.id}}", "{{ad.id}}") },
    { source: "tiktok", label: "TikTok ad", hint: "TikTok Ads Manager", url: ad("tiktok", "__CAMPAIGN_ID__", "__CID__") },
    { source: "linkedin", label: "LinkedIn ad", hint: "LinkedIn Campaign Manager", url: `${base}?utm_source=linkedin&utm_medium=paid` },
    { source: "google", label: "Google ad", hint: "Search and YouTube ads", url: ad("google", "{campaignid}", "{creative}") },
    { source: "bing", label: "Microsoft ad", hint: "Bing and Microsoft ads", url: ad("bing", "{CampaignId}", "{AdId}") },
    { source: "indeed", label: "Indeed", hint: "Job post on Indeed", url: post("indeed") },
    { source: "meta", label: "Instagram or Facebook post", hint: "Bio, story or normal post", url: post("instagram") },
    { source: "linkedin", label: "LinkedIn post", hint: "Company page or personal post", url: post("linkedin") },
    { source: "whatsapp", label: "WhatsApp", hint: "Chats and groups", url: post("whatsapp") },
  ];
}

/** How a job pays. Anything but "paid" is shown prominently, and people must accept it before they can apply. */
export const PAY_TYPES = ["paid", "allowance", "unpaid"] as const;
export type PayType = (typeof PAY_TYPES)[number];
export const PAY_LABEL: Record<PayType, string> = { paid: "Paid", allowance: "Allowance only", unpaid: "Unpaid" };
/** The notice on the job page and form, and what applicants agree to; null for a normal paid job. */
export function payNotice(type: PayType, amount = ""): { title: string; text: string; accept: string } | null {
  if (type === "unpaid") return { title: "This role is unpaid", text: "There is no salary or allowance. Please apply only if you're happy with that.", accept: "I understand this role is unpaid, and I'm happy to go ahead." };
  if (type === "allowance")
    return { title: "This role pays an allowance only", text: `There is no salary${amount ? `. The allowance is ${amount}` : ""}. Please apply only if you're happy with that.`, accept: `I understand this role pays an allowance only${amount ? ` (${amount})` : ""}, not a salary, and I'm happy to go ahead.` };
  return null;
}

export function slugify(s: string): string {
  return s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "role";
}

/** Months an applicant's details are kept (unless hired). The apply form states this, and the sync job enforces it. */
export const KEEP_MONTHS = 12;
export const MAX_CV_BYTES = 8 * 1024 * 1024;

export const EMPLOYMENT_TYPES = ["Full-time", "Part-time", "Contract", "Internship"];
export const WORKPLACES = ["On-site", "Hybrid", "Remote"];
export const EXPERIENCE = ["No experience", "Less than 1 year", "1–2 years", "3–5 years", "6–10 years", "More than 10 years"];
export const VISA = ["UAE national", "Own or family visa", "Employment visa", "Visit visa", "Cancelled visa", "Outside the UAE"];
export const NOTICE = ["Immediately", "Within 2 weeks", "1 month", "2 months", "3 months or more"];
export const HEARD = ["Facebook or Instagram", "TikTok", "LinkedIn", "Indeed", "Google", "WhatsApp", "Friend or colleague", "Other"];

const DXB = "Asia/Dubai";
export const fmtDate = (iso: string | Date) => new Date(iso).toLocaleDateString("en-GB", { timeZone: DXB, day: "numeric", month: "short", year: "numeric" });
export const fmtDateTime = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: DXB, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
/** YYYY-MM-DD in Dubai. */
export const dubaiDay = (d: Date | string = new Date()) => new Date(d).toLocaleDateString("en-CA", { timeZone: DXB });
export function ago(iso: string, now = Date.now()): string {
  const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60000));
  if (m < 60) return m < 1 ? "just now" : `${m}m ago`;
  if (m < 1440) return `${Math.floor(m / 60)}h ago`;
  return `${Math.floor(m / 1440)}d ago`;
}
export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
