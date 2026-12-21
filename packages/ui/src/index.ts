// React components for the TUEGO tracker. Each takes its data through props and holds no global state,
// so another app can embed it. Import "@tuego/ui/styles.css" once; theme through the --tt-* CSS variables.
export { EnquiryTable, FollowUpBadge, type EnquiryListItem, type EnquiryTableProps } from "./EnquiryTable";
export { DateRangeInputs } from "./DateRangeInputs";
export { clampRange } from "./date-range";
export { EnquiryFilters, type EnquiryFilterValues, type EnquiryFiltersProps } from "./EnquiryFilters";
export { EnquiryReview, NFC_QUALIFICATION, TUEGO_QUALIFICATION, type EnquiryReviewProps, type QualificationCriteria, type ReviewerOption } from "./EnquiryReview";
export { AuditLog } from "./AuditLog";
export { CampaignPerformance, type CampaignPerformanceProps } from "./CampaignPerformance";
export { CostPerQualifiedEnquiryCard, StatCard, type CostPerQualifiedEnquiryCardProps } from "./CostPerQualifiedEnquiryCard";
export { ConnectorStatusCard, type ConnectorStatusCardProps, type ConnectorState } from "./ConnectorStatusCard";
export { ReviewerList, type ReviewerListProps, type ReviewerRow } from "./ReviewerList";
export { SiteTrafficTable, AnalyticsStatusCard, type SiteTrafficRow, type AnalyticsStatusCardProps } from "./SiteTraffic";
export {
  Sidebar,
  TopNav,
  BrandLogo,
  FunnelChart,
  ChannelBars,
  BenchmarkTracker,
  KpiStrip,
  TrendChart,
  LeadQualityList,
  SourceCard,
  Ring,
  Bars,
  Delta,
  Icon,
  pctChange,
  type NavItem,
  type Kpi,
  type TrendSeries,
  type LeadItem,
  type LeadTab,
  type SourceCardProps,
  type IconName,
  type FunnelStep,
  type GoalRow,
  type GoalState,
} from "./Dashboard";
export { AdStatusBadge, CampaignStatusBadge, adIsOpen, adState, campaignState, type CampaignState } from "./StatusBadge";
export { AdDatesLine, formatDay } from "./AdDates";
export { StatusBadge } from "./StatusBadge";
export * from "./format";
export { makeTranslate, englishT, translatorFor, DICTIONARIES, LOCALES, type Locale, type Translate, type Dictionary } from "./i18n";
export { AdName } from "./AdPreview";
