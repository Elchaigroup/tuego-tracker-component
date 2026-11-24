import Link from "next/link";
import { formatDateTime } from "@tuego/ui";
import { syncAllAction } from "@/app/(app)/settings/actions";

export const PRESETS = [7, 30, 90] as const;

/** 7D / 30D / 90D chips, a custom date range and "Sync all now", shared by Overview and Paid ads. `keep` carries other filters through. */
export function PeriodControls({
  basePath,
  days,
  custom,
  range,
  lastSync,
  keep = {},
}: {
  basePath: "/" | "/ads";
  days: number;
  custom: boolean;
  range: { from: string; to: string };
  lastSync: string | null;
  keep?: Record<string, string>;
}) {
  return (
    <div className="page-tools">
      <form method="get" action={basePath} className="range">
        <nav className="chips" aria-label="Period">
          {PRESETS.map((d) => (
            <Link key={d} href={`${basePath}?${new URLSearchParams({ days: String(d), ...keep })}`} aria-current={!custom && d === days ? "true" : undefined}>
              {d}D
            </Link>
          ))}
        </nav>
        <input type="date" name="from" defaultValue={range.from} aria-label="From" />
        <input type="date" name="to" defaultValue={range.to} aria-label="To" />
        {Object.entries(keep).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <button className="tt-button" type="submit">
          Apply
        </button>
      </form>
      <form action={syncAllAction} className="range" title={lastSync ? `Last sync ${lastSync}` : "Never synced"}>
        <input type="hidden" name="back" value={basePath} />
        <span className="muted">Last sync {lastSync ? formatDateTime(lastSync) : "never"}</span>
        <button className="tt-button tt-button-ghost" type="submit">
          Sync all now
        </button>
      </form>
    </div>
  );
}
