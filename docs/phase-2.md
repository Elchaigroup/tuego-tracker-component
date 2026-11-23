# Phase two: a plain-language scheduler (not built)

Goal: people describe in plain language what to track and when ("every Monday at 8 Dubai time, sync LinkedIn and send me cost per qualified enquiry by creative for last week"), and the tracker turns that into scheduled syncs and reports, using the Claude API.

Phase one leaves these seams for it.

## Seams already in place

| Seam | Where | What phase two does with it |
|---|---|---|
| `SyncService` interface | `packages/core/src/jobs.ts` | The scheduler calls `syncPlatform` / `syncAll` with `trigger: "scheduler"`. No new sync code. |
| `DbSyncService` | `apps/web/src/server/sync-service.ts` | The Postgres implementation. Every run already writes a `jobs` row. |
| `jobs` table | `apps/web/src/db/schema.ts` | Already has `kind` (`platform_sync` \| `report`), `status` (incl. `queued`), `trigger` (incl. `scheduler`), `params`, `result`, `error`, `scheduled_for`, `created_by`, and a reserved `instruction` column for the plain-language request. |
| `JobKind` / `JobTrigger` / `JobRecord` types | `packages/core/src/jobs.ts` | Shared by the app and any embedding software. |
| Metric maths | `packages/core/src/metrics.ts` (`buildPerformanceReport`) | Report jobs reuse it; no new maths. |
| Reporting loader | `apps/web/src/server/reporting.ts` (`loadDashboard`) | A report job calls it for its date range. |
| Cron route | `apps/web/src/app/api/cron/sync/route.ts` | Becomes, or sits next to, a dispatcher that runs due jobs. |
| UI components | `packages/ui` | `CampaignPerformance` and `CostPerQualifiedEnquiryCard` render report results in the app or an email. |

## Suggested design

1. **Tables**
   - `schedules`: `id`, `owner`, `instruction` (the user's words), `cron` (normalised), `timezone`, `action` (`platform_sync` \| `report`), `params` (jsonb: platforms, date window, grouping, recipients), `active`, `next_run_at`, `created_at`.
   - Reuse `jobs` for each run, with `trigger = "scheduler"` and `scheduled_for`.
2. **Understanding the request.** A Settings page with a text box. The server sends the instruction to the Claude API with tool definitions such as `create_schedule`, `run_sync_now`, `build_report`, each with a JSON schema that mirrors `PlatformSyncParams` and the report params. Claude replies with a tool call; the server validates it with zod, shows the user a plain summary ("Every Monday 08:00 Asia/Dubai: sync LinkedIn for the last 7 days, then email a creative report to you"), and saves only after they confirm. Use a current Claude model (for example `claude-sonnet-5-5`), read the key from `ANTHROPIC_API_KEY`, and never send enquiry contents to the model: only the instruction and the list of platforms and campaigns.
3. **Dispatcher.** A Vercel Cron entry every 15 minutes calls `/api/cron/dispatch`: it finds schedules with `next_run_at <= now()`, inserts `queued` jobs, runs them through `SyncService` (or the report builder), marks them `succeeded`/`failed`, and advances `next_run_at`. Use `SELECT … FOR UPDATE SKIP LOCKED` so overlapping runs never double-process.
4. **Reports.** A report job stores its `PerformanceReport` in `jobs.result` and sends it (email via the Elchai mail provider, or Slack). Report payloads carry aggregates only: no names or emails.
5. **Guardrails.** Only admins create schedules; each schedule shows its owner and last runs; the audit log records create/edit/delete; a per-user cap on schedules and a minimum interval (for example hourly) keep API usage bounded.

## What not to change

- The ingest contract and the `SyncService` interface: the site and phase-one code depend on them.
- The rule that personal data never leaves the tracker for ad platforms or the model.
