# Changelog

## 0.1.0

- 2026-11-23 08:30 UTC: Monorepo scaffolded (pnpm workspace: core, connectors, ui, web), versions pinned.
- 2026-11-23 08:30 UTC: Core: ingest schema, email normalisation and contact dedup, cost-per-qualified-enquiry maths with tests, SyncService and job types.
- 2026-11-23 08:30 UTC: Connectors: LinkedIn adAnalytics (campaign × creative), Google Ads GAQL, Meta insights (off by default), with mocked-HTTP tests.
- 2026-11-23 08:30 UTC: UI: EnquiryTable, EnquiryFilters, EnquiryReview, AuditLog, CampaignPerformance, CostPerQualifiedEnquiryCard, ConnectorStatusCard, ReviewerList.
- 2026-11-23 08:30 UTC: Web: Postgres schema and first migration; POST /api/ingest/enquiries with site keys, CORS, rate limit, honeypot and idempotency.
- 2026-11-23 08:30 UTC: Web: Google sign-in limited to @elchaigroup.com reviewers; enquiry list with filters; review form with audit log; settings.
- 2026-11-23 08:30 UTC: Web: OAuth connect flows with encrypted tokens, daily Vercel Cron sync recorded in jobs, dashboard by campaign and creative.
- 2026-11-23 08:30 UTC: Seed script with labelled sample data; README, platform connection guide, ingest contract and phase-two notes.
- 2026-11-23 08:31 UTC: Ingest CORS also allows the Accept header; site:create defaults to https://www.tuego.ai and https://tuego.ai; test for the site's null-field payload.
- 2026-11-23 08:44 UTC: AUTH_DISABLED=true turns sign-in off for internal use; everyone acts as one internal admin.
- 2026-11-23 08:54 UTC: Campaign status and video views from all ad platforms (Google: metrics.video_trueview_views); GA4 sessions through a read-only service account, matched to campaigns; account IDs from Jasna's request pinned in .env.example.
- 2026-11-23 09:04 UTC: Redesigned UI: framed light layout with sidebar, KPI strip with period-over-period changes, trend chart, expandable lead list, per-source cards; enquiry search. Google Ads developer token optional (retired by Google 2026-09-09); guide updated for per-project access and live-read verification.
- 2026-11-23 09:27 UTC: Live on the Hostinger VPS at https://srv1855459.hstgr.cloud (Docker, Postgres 17, Caddy HTTPS, shared login, daily cron); production site key created for tuego.ai.
- 2026-11-23 09:53 UTC: Credentials created: GA4 service account and Google Ads OAuth client in elchai-ops (Explorer access approved, consent screen published); LinkedIn app 265159199 with redirect URL. Secrets installed on the server only.
- 2026-11-23 11:55 UTC: Allowed origins accept * patterns (letters, digits, hyphens only); pattern-matched submissions are stored as test records with their origin and excluded from reporting; enquiries:delete-test command.
- 2026-11-23 13:32 UTC: Google Ads API default moved from v22 (now blocked by Google) to v26.
- 2026-11-23 13:40 UTC: Campaign status (Active/Paused/Ended) shown everywhere a campaign appears: dashboard, Campaign matching, enquiry list and detail, lead list. Dashboard lists every synced campaign even with no spend. Sync all now button on Overview.
- 2026-11-25 UTC: Syncs include today so far (the window used to end yesterday, so the current day's spend appeared only the next morning) and run every 30 minutes instead of daily.
- 2026-11-25 UTC: Campaign matching is automatic: every sync reads the UTM tags each Google Ads and Meta ad uses (final URLs, URL suffixes, url_tags) and matches enquiries and GA4 sessions by them. Settings → Campaign matching shows the detected tags; a manual tag is now an override. Migration 0003 adds the detected-tag columns.
- 2026-11-25 UTC: Italian. An EN / IT switch in the header (remembered in a cookie) translates the whole interface: navigation, Overview, Paid ads, Enquiries, enquiry review, Settings, sign-in, badges, audit log and known sync messages. Translation is done in the app (English text as the key, no outside service), so no enquiry data leaves the tracker; untranslated text falls back to English. Dates follow the language; numbers and currency keep their current format.
- 2026-11-26 UTC: Export menu on Overview and Paid ads: an in-depth PDF report (A4, printed on the server by headless Chromium from /report) and an Excel workbook with every number (10 sheets incl. raw ad and GA4 rows), in English or Italian, for the period on screen. Aggregates only. The Docker image now includes Chromium.
- 2026-11-26 UTC: QA submissions are test records: ingest flags reserved test email domains (example.com, .test, .invalid…) and "QA test" names; migration 0004 flagged the existing ones and recounted contacts.
- 2026-11-26 UTC: Campaign analyst (Insights) and Ask, on the Claude API: an Analyst agent and a Critic agent produce a checked daily analysis with recommendations, experiments and ad copy; Ask answers questions about any number with the working shown. Read-only tools over aggregates; English and Italian; daily caps. Migration 0005 adds agent_runs and agent_questions.
- 2026-11-26 UTC: Insights: "Run analysis" is a menu (period, report language) like Export, instead of controls across the header.
- 2026-11-27 UTC: Brands. A switcher in the header moves the whole tracker between TUEGO and Center AI Vision. Each brand's data lives in its own Postgres schema (`cav` for Center AI Vision, created by the migrate script), with its own ad connections, GA4 property (CAV_GA4_PROPERTY_ID), sites, enquiries, analyses and questions; reviewers are shared. Exports, the analyst and Ask name the brand; the cron sync and analysis run for every brand. scripts/share-connection.ts reuses a login for another brand's account.
- 2026-11-27 UTC: Insights and Ask follow the EN / IT switch. An analysis or answer is written in the reader's language, then translated into the other one (Claude Sonnet 5.5, AGENT_TRANSLATE_MODEL) and stored; older items are translated the first time they are viewed. Ids, ratings, numbers and names are copied from the original, so a translation cannot change a figure. Migration 0006 adds the translations columns.
- 2026-11-27 UTC: Insights reads as a report: contents sidebar, summary with health, key counts and the Critic's check, numbered actions with Do / Why / Expected impact / Critic, findings grouped by severity, tracking issues and experiments as tables, ad copy as compact cards. Earlier analyses move to a menu. Ask shows questions and answers as one list.
- 2026-11-27 UTC: Center AI Vision logo in the header and on its report cover (replaces the "C" monogram).
- 2026-11-27 UTC: Paid ads: campaigns split into Active (shown first) and Paused or ended tabs, each with its own total.
