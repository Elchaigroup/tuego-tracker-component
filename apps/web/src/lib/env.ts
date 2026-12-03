import type { Platform } from "@tuego/core";

// Environment, read lazily so builds and tests do not need every variable.

const bool = (v: string | undefined, fallback: boolean) => (v == null || v === "" ? fallback : /^(1|true|yes|on)$/i.test(v));

export const env = {
  appUrl: () => (process.env.APP_URL ?? process.env.AUTH_URL ?? "http://localhost:3210").replace(/\/$/, ""),
  allowedEmailDomain: () => (process.env.ALLOWED_EMAIL_DOMAIN ?? "elchaigroup.com").toLowerCase(),
  adminEmails: () =>
    (process.env.ADMIN_EMAILS ?? "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  cronSecret: () => process.env.CRON_SECRET ?? "",
  ingestPerMinute: () => Number(process.env.INGEST_RATE_LIMIT_PER_MINUTE ?? 10),
  ingestPerHour: () => Number(process.env.INGEST_RATE_LIMIT_PER_HOUR ?? 60),
  ipHashSalt: () => process.env.IP_HASH_SALT ?? process.env.AUTH_SECRET ?? "tuego-dev-salt",
  syncLookbackDays: () => Number(process.env.SYNC_LOOKBACK_DAYS ?? 7),
  /** Internal use without sign-in: everyone who can reach the app acts as one admin user. */
  authDisabled: () => bool(process.env.AUTH_DISABLED, false),
  internalUserEmail: () => (process.env.INTERNAL_USER_EMAIL ?? "internal@elchaigroup.com").toLowerCase(),
  devLogin: () => process.env.NODE_ENV === "development" && bool(process.env.AUTH_DEV_LOGIN, false),
  googleAuthConfigured: () => Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET),

  ga4PropertyId: () => (process.env.GA4_PROPERTY_ID ?? "").trim(),
  /** Service-account JSON key, raw or base64. Keep it in the deployment's secret store (Vercel env), never in git. */
  ga4ServiceAccountKey: () => process.env.GA4_SERVICE_ACCOUNT_KEY ?? "",
  ga4Enabled: () => bool(process.env.GA4_ENABLED, true),

  /** Claude API key for the campaign analyst and the Ask page. Without it both are off. */
  anthropicApiKey: () => (process.env.ANTHROPIC_API_KEY ?? "").trim(),
  /** Model the Analyst, Critic and Ask agents use. */
  agentModel: () => (process.env.AGENT_MODEL ?? "claude-sonnet-5-5").trim(),
  /** Model that translates finished analyses and answers into the other interface language. */
  translateModel: () => (process.env.AGENT_TRANSLATE_MODEL ?? "claude-sonnet-5-5").trim(),
  /** Days the scheduled analysis covers, ending today. */
  agentAnalysisDays: () => Number(process.env.AGENT_ANALYSIS_DAYS ?? 30),
  /** Spending guard: most analyses and questions per UTC day. */
  agentRunsPerDay: () => Number(process.env.AGENT_RUNS_PER_DAY ?? 6),
  agentQuestionsPerDay: () => Number(process.env.AGENT_QUESTIONS_PER_DAY ?? 100),

  platformEnabled: (p: Platform): boolean =>
    ({
      linkedin: bool(process.env.LINKEDIN_ENABLED, true),
      google_ads: bool(process.env.GOOGLE_ADS_ENABLED, true),
      // Meta tagging is off for this release.
      meta: bool(process.env.META_ENABLED, false),
      // Off until the Microsoft Advertising keys are set and the connection has been tested.
      microsoft_ads: bool(process.env.MICROSOFT_ADS_ENABLED, false),
      tiktok: bool(process.env.TIKTOK_ENABLED, false),
    })[p],
};

export function redirectUri(platform: Platform): string {
  return `${env.appUrl()}/api/connect/${platform}/callback`;
}
