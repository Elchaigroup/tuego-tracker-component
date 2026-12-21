import type { DateRange, Platform } from "./types";

// Seams for phase two (a Claude-driven scheduler). Phase one only uses "platform_sync" jobs fired by Vercel Cron,
// but every run goes through these types so a scheduler can create, run and read jobs the same way.

export const JOB_KINDS = ["platform_sync", "analytics_sync", "sales_sync", "report"] as const;
export type JobKind = (typeof JOB_KINDS)[number];

export const JOB_STATUSES = ["queued", "running", "succeeded", "failed", "skipped"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

/** Who asked for the run. Phase two adds "scheduler" runs created from plain-language instructions. */
export type JobTrigger = "cron" | "manual" | "scheduler";

export interface PlatformSyncParams {
  platform: Platform;
  range: DateRange;
}

export interface JobRecord {
  id: string;
  kind: JobKind;
  status: JobStatus;
  trigger: JobTrigger;
  params: unknown;
  result: unknown;
  error: string | null;
  scheduledFor: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  createdBy: string | null;
}

export interface SyncResult {
  platform: Platform;
  range: DateRange;
  campaigns: number;
  insightRows: number;
}

/**
 * Runs platform syncs. The cron route calls it today; a scheduler can call it tomorrow.
 * Implementations record each run in the jobs table.
 */
export interface SyncService {
  /** Sync one platform for a date range, recording a job. */
  syncPlatform(params: PlatformSyncParams, trigger: JobTrigger, actor?: string): Promise<JobRecord>;
  /** Sync every enabled, connected platform. */
  syncAll(range: DateRange, trigger: JobTrigger, actor?: string): Promise<JobRecord[]>;
}

/**
 * The sync window: the last `days` full days plus today so far (UTC). Platforms restate recent days, and
 * each sync replaces the whole window, so today's partial figures are corrected by the next run.
 */
export function trailingRange(days: number, today = new Date()): DateRange {
  const end = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  const start = new Date(end);
  start.setUTCDate(end.getUTCDate() - days);
  return { from: isoDate(start), to: isoDate(end) };
}

export function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}
