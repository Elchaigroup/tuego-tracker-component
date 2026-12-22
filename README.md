# TUEGO Tracker

Enquiry review and ad reporting for the TUEGO campaigns run by Elchai Group. It is the source of truth for walkthrough enquiries and their qualification, and it reports **cost per qualified enquiry** (campaign spend ÷ unique qualified contacts) against the **US$200** benchmark, by campaign and creative.

- **Ingest:** the marketing site posts each "Book a walkthrough" form to `POST /api/ingest/enquiries` ([contract](docs/ingest-contract.md)).
- **Team API:** the mail team's system reads new enquiries with the reply to send from `GET /api/v1/enquiries` and marks them replied ([guide](docs/team-api.md)). Replies per topic and API keys are in Settings → Replies.
- **Review:** reviewers (@elchaigroup.com Google accounts on an allowlist) qualify each enquiry. They can mark an internal request as a test or restore a manually marked request. Both actions are audited and preserve the qualification.
- **Ad data:** syncs every 30 minutes from the LinkedIn Marketing API and Google Ads API (Meta built, switched off): campaign status, spend, impressions, clicks, video views and reported conversions ([how to connect](docs/connect-platforms.md)).
- **Site traffic:** daily GA4 sessions through a read-only service account, matched to campaigns and creatives.
- **Reporting:** spend, clicks, platform conversions, enquiries, unique contacts, qualified contacts and cost per qualified enquiry, matched through `utm_campaign` and `utm_content`.

Phase two (a plain-language scheduler using the Claude API) is not built; the seams are described in [docs/phase-2.md](docs/phase-2.md).

## Structure

A pnpm workspace. The packages have no dependency on the app, so other Elchai software can reuse them.

| Path | What it is |
|---|---|
| `packages/core` | Domain types, the ingest zod schema, email normalisation and contact dedup, metric maths (`buildPerformanceReport`, `costPerQualified`), job and `SyncService` types. No UI, no database. |
| `packages/connectors` | One adapter per ad platform behind `AdPlatformConnector` (`fetchCampaigns`, `fetchDailyInsights(range)`, plus OAuth helpers): LinkedIn, Google Ads (GAQL), Meta. Uses `fetch` only. |
| `packages/ui` | React components that take data through props and hold no global state: `EnquiryTable`, `EnquiryFilters`, `EnquiryReview`, `AuditLog`, `CampaignPerformance`, `CostPerQualifiedEnquiryCard`, `StatCard`, `ConnectorStatusCard`, `ReviewerList`. Import `@tuego/ui/styles.css`; theme with the `--tt-*` CSS variables. Forms use plain `action` props, so they work with React 19 server actions or client handlers. |
| `apps/web` | Next.js App Router app: Postgres via Drizzle, Auth.js, ingest API, review pages, settings, OAuth connect flows, Vercel Cron sync. |

Versions are pinned: Next.js 16.4.6, React 19.3.1, Drizzle ORM 0.45.4 / drizzle-kit 0.31.11, Auth.js (next-auth) 5.0.0-beta.32, zod 4.6.7, postgres.js 3.4.9, TypeScript 6.0.3, Vitest 4.1.12, ESLint 10.15.0, pnpm 12.21.0. Notes: Auth.js v5 has only ever shipped as a beta and is the version Auth.js recommends for the App Router; TypeScript 7 (the native compiler) is out but typescript-eslint does not support it yet, so the repo uses 6.0.3; postgres.js and Vitest stay on their previous major lines (3.x, 4.x) because the new majors are under a month old.

## Local setup

Needs Node 22 or later, pnpm 12 (`npm i -g pnpm@12.21.0`) and a local Postgres.

```bash
pnpm install
createdb tuego_tracker
cp apps/web/.env.example apps/web/.env.local   # then fill in the values below
pnpm db:migrate
pnpm --filter @tuego/web site:create --slug tuego.ai --name "TUEGO marketing site" --origin https://tuego.ai --origin http://localhost:3000
pnpm --filter @tuego/web reviewer:add --email you@elchaigroup.com --role admin
pnpm db:seed          # optional SAMPLE DATA, every row flagged is_sample
pnpm dev              # http://localhost:3210
```

To use the app with no sign-in at all (internal use on your own machine), set `AUTH_DISABLED=true`. For local sign-in without Google but with the allowlist, set `AUTH_DEV_LOGIN=true` in `.env.local`: the sign-in page then offers a development form that accepts any **allowlisted** reviewer email. It is ignored outside `next dev`.

Remove sample data with `pnpm db:seed --clear`. The seed also creates a local-only site with key `tsk_sample_local_dev`.

## Commands

| Command | What it does |
|---|---|
| `pnpm dev` | Run the app on port 3210. |
| `pnpm test` | All tests: core metric maths and dedup, connectors (mocked HTTP), UI components, and app integration tests against an in-memory Postgres (PGlite) with the real migrations: ingest idempotency (including concurrent replays), dedup, CORS, honeypot, rate limit, review audit, sync jobs. |
| `pnpm lint` / `pnpm typecheck` | ESLint and `tsc` across the workspace. |
| `pnpm build` | Production build of the app. |
| `pnpm db:generate` | Generate a SQL migration after changing `apps/web/src/db/schema.ts`. |
| `pnpm db:migrate` | Apply migrations to `DATABASE_URL`. |
| `pnpm db:seed [--clear]` | Add or remove sample data. |
| `pnpm --filter @tuego/web site:create …` | Create a site and print its public site key (add `--rotate-key` to replace it). |
| `pnpm --filter @tuego/web reviewer:add --email … [--role admin]` | Add a reviewer from the command line. |

## Environment variables

Set these in `apps/web/.env.local` locally and in the Vercel project for production. `apps/web/.env.example` has the same list with comments.

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | yes | Postgres connection string (use the pooled URL on Vercel). |
| `APP_URL` | yes | Public URL, no trailing slash. OAuth redirect URIs are built from it. |
| `AUTH_SECRET` | yes | Auth.js secret (`openssl rand -base64 32`). |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | yes | Google OAuth client for sign-in. |
| `ALLOWED_EMAIL_DOMAIN` | no (`elchaigroup.com`) | Only Workspace accounts on this domain can sign in. |
| `ADMIN_EMAILS` | first deploy | Comma-separated; added as admins on first sign-in. |
| `AUTH_DISABLED` | no (`false`) | `true` turns sign-in off: every visitor acts as one internal admin (`INTERNAL_USER_EMAIL`, shown in the audit log). Only for a machine or network nobody else can reach. |
| `AUTH_DEV_LOGIN` | no | `true` enables the local development sign-in (dev server only). |
| `TOKEN_ENCRYPTION_KEY` | yes | 32 bytes base64; encrypts platform tokens. Do not change once tokens are stored. |
| `CRON_SECRET` | yes | Vercel Cron bearer secret for `/api/cron/sync`. |
| `IP_HASH_SALT` | no | Salt for hashing client IPs (raw IPs are never stored). Defaults to `AUTH_SECRET`. |
| `INGEST_RATE_LIMIT_PER_MINUTE`, `INGEST_RATE_LIMIT_PER_HOUR` | no (10, 60) | Ingest limits per IP and site. |
| `SYNC_LOOKBACK_DAYS` | no (7) | Full days re-pulled on each sync, plus today so far. |
| `DATABASE_POOL_MAX` | no (5) | Connections per server instance. |
| `LINKEDIN_ENABLED`, `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET`, `LINKEDIN_API_VERSION`, `LINKEDIN_AD_ACCOUNT_ID` | for LinkedIn | See [connect-platforms](docs/connect-platforms.md#1-linkedin-marketing-developer-platform-access). |
| `GOOGLE_ADS_ENABLED`, `GOOGLE_ADS_CLIENT_ID`, `GOOGLE_ADS_CLIENT_SECRET`, `GOOGLE_ADS_LOGIN_CUSTOMER_ID`, `GOOGLE_ADS_API_VERSION`, `GOOGLE_ADS_AD_ACCOUNT_ID` | for Google Ads | See [connect-platforms](docs/connect-platforms.md#2-google-ads-cloud-project-access-and-oauth-client). |
| `GA4_PROPERTY_ID`, `GA4_SERVICE_ACCOUNT_KEY`, `GA4_ENABLED` | for GA4 | Property ID and the service account's JSON key (raw or base64). See [connect-platforms](docs/connect-platforms.md#3-google-analytics-4-service-account-read-only). |
| `META_ENABLED` (`false`), `META_APP_ID`, `META_APP_SECRET`, `META_API_VERSION`, `META_AD_ACCOUNT_ID` | later | Meta is built but off for this release. |

## Email signatures

In **Settings → Replies → Email signature**, upload an HTML signature, check the preview and plain-text
fallback, then save. One signature applies to every reply topic and the fallback for the selected brand.
Only admins can save it. Clear both fields and save to remove it. Saved replies show the complete email
preview. Editing the signature never sends emails or changes existing enquiry reply status.

The HTML is trusted administrator-authored email content, always previewed in a sandboxed, opaque-origin
iframe with a restrictive CSP; never insert it into the tracker's page DOM. Client enquiry fields are escaped
before being included in `reply.html`. Plain-text consumers continue to use `reply.body`, including the text
signature. The mailer must support `reply.html` to display the formatted version (see `docs/team-api.md`).

## Live deployment (Hostinger VPS)
The tracker runs at **https://tuego-tracker.200-141-4-102.sslip.io** (also https://srv1855459.hstgr.cloud) on the Hostinger VPS (`200.141.4.102`, Ubuntu 24.04), in Docker under `/opt/tuego-tracker`, separate from the other app on that server:

- `deploy/docker-compose.yml`: Postgres 17 (data in the `pgdata` volume), the tracker, and Caddy (automatic Let's Encrypt HTTPS).
- `deploy/Caddyfile`: dashboard pages need a shared login (user `elchai`; password in Charles's macOS Keychain under "TUEGO tracker (srv1855459.hstgr.cloud)"). The ingest endpoint, OAuth callbacks, cron and health check stay public.
- `deploy/.env.production`: secrets, generated locally and copied once to the server with mode 600, never committed. The server copy is now the source of truth: add or change a secret with `deploy/set-secret.sh NAME` (hidden input), never by copying the local file over it.
- `/etc/cron.d/tuego-tracker`: runs `deploy/cron-sync.sh` every 30 minutes (log: `/var/log/tuego-tracker-sync.log`).

Deploy a new version from the repo root on the Mac. It builds the new image, migrates with it while the old app keeps running, then restarts: the app reads every brand's schema, so a new brand's schema must exist before the new code starts.

```bash
git archive HEAD | ssh tuego-vps 'tar -x -C /opt/tuego-tracker' && ssh tuego-vps 'cd /opt/tuego-tracker/deploy && docker compose --env-file .env.production build web && docker compose --env-file .env.production run --rm -T web pnpm --filter @tuego/web exec tsx scripts/migrate.ts && docker compose --env-file .env.production up -d'
```

**Preview deployments.** The tuego.ai site also accepts `https://tuego-marketing-page-*-info-17855782s-projects.vercel.app` (`*` matches letters, digits and hyphens only). Enquiries from a pattern origin are test records: tagged "Test (preview)", hidden from the enquiry list unless "Test records" is set to include, and never counted in reporting. Delete them with:

```bash
ssh tuego-vps 'cd /opt/tuego-tracker/deploy && docker compose --env-file .env.production run --rm --no-deps -T web pnpm --filter @tuego/web exec tsx scripts/delete-test-enquiries.ts --yes'
```

Without `--yes` it only reports how many it would delete. The command keeps manually marked test requests and their history.

`tuego-vps` is the SSH host entry in `~/.ssh/config` (key `~/.ssh/id_ed25519_hostinger_vps`).

## Deploying to Vercel (alternative)

1. **Postgres.** Create a database (Neon through the Vercel Marketplace is simplest; Supabase or RDS also work). Copy the **direct** (unpooled) connection string, e.g. Neon's `DATABASE_URL_UNPOOLED`, and set it as `DATABASE_URL`: each brand's schema is chosen per connection, which a pooled address refuses.
2. **Migrate** from your machine against it: `DATABASE_URL=… pnpm db:migrate`. Repeat after every schema change, before deploying the code that needs it.
3. **Site key.** `DATABASE_URL=… pnpm --filter @tuego/web site:create --slug tuego.ai --name "TUEGO marketing site" --origin https://www.tuego.ai --origin https://tuego.ai` prints `NEXT_PUBLIC_TRACKER_SITE_KEY`.
4. **Vercel project.** Import the repository, set **Root Directory** to `apps/web` (Vercel detects the pnpm workspace and installs from the root), Node.js 24. Because the repo pins pnpm 12 through `packageManager`, add the environment variable `ENABLE_EXPERIMENTAL_COREPACK=1` so Vercel uses that exact pnpm.
5. **Environment variables** from the table above, with `APP_URL` set to the production domain.
6. **Google sign-in client** and **platform credentials** (Google Ads access is now granted per Cloud project; there is no developer token to apply for): [docs/connect-platforms.md](docs/connect-platforms.md).
7. **Cron.** `apps/web/vercel.json` schedules `/api/cron/sync` every 30 minutes; Vercel sends `CRON_SECRET` automatically.
8. **Marketing site.** Give it `NEXT_PUBLIC_TRACKER_URL=<APP_URL>` and `NEXT_PUBLIC_TRACKER_SITE_KEY=<key from step 3>`.
9. Sign in with an `ADMIN_EMAILS` account, add reviewers in Settings, connect LinkedIn and Google Ads, press **Sync now**.

## Exports

**Export** (on Overview and Paid ads, for the period on screen) offers, in English or Italian:

- **PDF report**: an in-depth A4 report: summary with computed key findings, benchmark status, funnel, platforms, campaigns, creatives, daily trend, GA4 traffic, enquiry quality by every dimension, and definitions. `GET /api/export/pdf?from=YYYY-MM-DD&to=YYYY-MM-DD&lang=en|it`. The server prints `/report` with headless Chromium (installed in the Docker image; `CHROMIUM_PATH` overrides the binary) through a signed link valid for two minutes; at most two PDFs render at once.
- **Excel workbook**: every number in 10 sheets (summary, platforms, campaigns, creatives, daily, raw ad rows, raw GA4 rows, enquiry quality, definitions) with real number cells, frozen headers and filters. Text that starts with =, +, - or @ (also after leading spaces or a line break, or in full-width form) or with a control character (ad tags, campaign or creative names) is written as plain text in the Text format, never as a formula. `GET /api/export/xlsx?…` with the same parameters.
- **Open report in browser**: `/report?…`, with a print button.

Both contain aggregates only: no names, emails, phone numbers or free text from enquiries, so they can be shared.

## Campaign analyst and Ask (Claude)

Needs `ANTHROPIC_API_KEY` (Claude API, billed per use in the Anthropic Console; a Claude.ai subscription does not cover it). Without it both pages say so and do nothing.

- **Insights** (`/insights`): an Analyst agent (Claude Sonnet 5.5) reads every figure through read-only tools and submits findings, prioritised recommendations, experiments, new ad copy and tracking issues; a Critic agent then re-checks each recommendation against the data and keeps, revises or drops it. Runs every morning at 05:00 UTC (`deploy/cron-agent.sh` → `GET /api/cron/agent`, `Authorization: Bearer $CRON_SECRET`, `?lang=it` for Italian) and on demand ("Run analysis now"). History is kept in `agent_runs`.
- **Ask** (`/ask`): anyone with a doubt about a number asks in plain words; the agent looks the figures up, shows the calculation and explains differences with the ad platforms (time zones, sync timing, paid vs all sources, test/spam exclusions, attribution). Kept in `agent_questions`.
- The agents read the same aggregates as the exports (`server/agent/tools.ts`): no names, emails, phone numbers or free text from enquiries. They cannot change anything, in the tracker or in the ad platforms.
- Spending guards: `AGENT_RUNS_PER_DAY` (default 6) and `AGENT_QUESTIONS_PER_DAY` (default 100). `AGENT_MODEL` (default `claude-sonnet-5-5`), `AGENT_ANALYSIS_DAYS` (default 30). Each page shows the upper-bound API cost of a run.
- Language: each analysis and answer is written in the language of whoever started it and translated into the other (`AGENT_TRANSLATE_MODEL`, default `claude-sonnet-5-5`, about $0.10 a report), so the EN / IT switch covers everything. Ids, ratings, numbers and names are copied from the original (`server/agent/translate.ts`).
- Provider code is confined to `server/agent/engine.ts`, so another model provider can be added behind `runAgent`.

## Brands (TUEGO, Center AI Vision, NFC, OpenReal)

The brand name in the header is a switcher. Every page, export, analysis and Ask question is for the brand selected there (a cookie), and brands never mix:

- Each brand's data is in its own Postgres schema: TUEGO in `public`, Center AI Vision in `cav`, NFC in `nfc`, OpenReal in `openreal` (`src/lib/brands.ts`). `scripts/migrate.ts` creates each schema and applies the same migrations to it (history in `drizzle_cav`, `drizzle_nfc`, `drizzle_openreal`). Reviewers and sign-in are shared and live in `public`.
- Ad accounts are connected per brand: select the brand, then Settings → Connect. A login that already sees the other brand's account can be reused without signing in again: `pnpm --filter @tuego/web exec tsx scripts/share-connection.ts --from tuego --to cav --platform google_ads --account 144-472-3405`.
- Per-brand settings use the brand's prefix: `CAV_GA4_PROPERTY_ID`, `CAV_GOOGLE_ADS_AD_ACCOUNT_ID`, `CAV_META_AD_ACCOUNT_ID`, `CAV_LINKEDIN_AD_ACCOUNT_ID`; NFC's are `NFC_GA4_PROPERTY_ID`, `NFC_GOOGLE_ADS_AD_ACCOUNT_ID` and so on, OpenReal's `OPENREAL_GA4_PROPERTY_ID`, `OPENREAL_GOOGLE_ADS_AD_ACCOUNT_ID` and so on. The GA4 service account must be a Viewer on each brand's property.
- A brand's website posts enquiries with its own site key: `pnpm site:create --brand cav --slug <domain> --name "Center AI Vision site" --origin https://<domain>`. The ingest endpoint finds the brand from the key. Center AI Vision's form posts `"form": "gpu_capacity"` (docs/ingest-contract.md); its request (GPUs, count, duration, start, organisation type) shows on the enquiry list and detail, and in the report's enquiry quality by organisation type, GPU and duration.
- The cron sync and the 05:00 morning analysis cover every brand (`/api/cron/agent?brand=cav` for one). A brand with no ad spend or enquiries yet can be left out of the paid morning run with `morningAnalysis: false` in `src/lib/brands.ts`; `?brand=` or "Run analysis now" still runs it by hand.
- NFC has a **Sales** tab: its TUEGO Sales lines (NFC 1 to NFC 7) with, per line, leads, drafts, emails sent by a person, replies, qualified dealers, walkthroughs held, business verifications started, Apollo credits and Apollo credits per qualified dealer, then replies by category and the leads' line of origin (UTMs), plus the NFC checklist. It reads `sales_line_days` in the `nfc` schema, which every sync pulls from TUEGO once `NFC_TUEGO_SALES_NUMBERS_URL` and `NFC_TUEGO_SALES_NUMBERS_KEY` are set ([contract](docs/ingest-contract.md#nfc-sales-lines-pulled-from-tuego)); until then it shows the seed's sample rows locally. NFC enquiries are reviewed against NFC's criteria instead of "fits TUEGO".
- To add a company: admins pick **+ Add company** in the brand menu and give its name and logo. The tracker creates its schema (`co_<id>`) with every table straight away and lists it from `public.companies` (`src/server/companies.ts`); its description, Google Analytics property, daily analysis and website key are set in Settings → Company, its ad accounts in Settings → Data sources. Each deploy's migrations update the added companies' schemas too. The four built-in brands stay in `src/lib/brands.ts`.

## Matching and metrics

- **Contacts.** One contact per normalised work email (trimmed, lower-cased, `+tag` removed; dots ignored for Gmail). Repeat submissions link to the existing contact.
- **Qualified.** A contact is qualified for a campaign or creative row when any of its enquiries in that row is qualified. Spam is excluded everywhere.
- **Campaign matching (automatic).** At every sync the tracker reads the UTM tags each ad sends visitors with: Google Ads from the ad's final URL and URL suffixes, Meta from the creative's `url_tags` and links. `utm_campaign` then matches, case-insensitively, an override tag set in Settings → Campaign matching, the tags read from the campaign's ads, its platform ID, or its name; `utm_content` matches a creative the same way. LinkedIn does not let the tracker read ad posts without an extra permission, so tag LinkedIn ads with the campaign ID (dynamic UTM parameters), which always matches. Enquiries that match no campaign are counted as unattributed and shown under the table.
- **Cost per qualified enquiry** = spend ÷ unique qualified contacts. Above US$200 is highlighted; a row with spend over US$200 and no qualified contacts is also highlighted. All dates are UTC.

## Personal data

Nothing from an enquiry is sent to an ad platform: the platform connections use read-only scopes and only pull aggregate metrics. Client IPs are stored only as salted hashes. OAuth tokens are encrypted at rest. The site sends `li_fat_id` only with marketing consent.
# tuego-tracker-component
