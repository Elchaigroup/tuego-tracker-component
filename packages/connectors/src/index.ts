export * from "./types";
export { isPlatformOutage, platformReason } from "./http";
export { utmFrom, mergeUtm, type UtmTags } from "./utm";
export { createLinkedInConnector, LINKEDIN_SCOPES, type LinkedInConfig } from "./linkedin";
export { createGoogleAdsConnector, GOOGLE_ADS_SCOPES, type GoogleAdsConfig } from "./google-ads";
export {
  createGa4Connector,
  parseServiceAccountKey,
  GA4_SCOPE,
  type AnalyticsConnector,
  type Ga4Config,
  type ServiceAccountKey,
  type SiteTrafficRow,
} from "./ga4";
export { createMetaConnector, META_SCOPES, metaUsage, readMetaUsage, type MetaConfig, type MetaUsage } from "./meta";
export { createTikTokConnector, TIKTOK_SCOPES, type TikTokConfig } from "./tiktok";
export { createMicrosoftAdsConnector, MICROSOFT_ADS_SCOPES, type MicrosoftAdsConfig } from "./microsoft-ads";
