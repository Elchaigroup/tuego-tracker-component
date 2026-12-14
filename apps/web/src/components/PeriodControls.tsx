import Link from "next/link";
import { DateRangeInputs, formatDateTime, formatDubaiDateTime, type Locale, type Translate } from "@tuego/ui";
import type { BrandId } from "@/lib/brands";
import { syncAllAction } from "@/app/(app)/settings/actions";
import { ExportMenu } from "./ExportMenu";

export const PRESETS = [7, 30, 90] as const;

/** 7D / 30D / 90D chips, a custom date range and "Sync all now", shared by Overview and Paid ads. `keep` carries other filters through. */
export function PeriodControls({
  brandId,
  basePath,
  days,
  custom,
  range,
  lastSync,
  keep = {},
  today,
  t,
  locale,
}: {
  brandId: BrandId;
  basePath: "/" | "/ads";
  days: number;
  custom: boolean;
  range: { from: string; to: string };
  lastSync: string | null;
  keep?: Record<string, string>;
  /** Today in Dubai: the latest start date that can be picked. */
  today: string;
  t: Translate;
  locale: Locale;
}) {
  const dubaiSync = brandId === "nfc" && lastSync ? `${formatDubaiDateTime(lastSync)} (Dubai)` : null;
  return (
    <div className="page-tools">
      <form method="get" action={basePath} className="range">
        <nav className="chips" aria-label={t("Period")}>
          {PRESETS.map((d) => (
            <Link key={d} href={`${basePath}?${new URLSearchParams({ days: String(d), ...keep })}`} aria-current={!custom && d === days ? "true" : undefined}>
              {t("{n}D", { n: d })}
            </Link>
          ))}
        </nav>
        <DateRangeInputs key={`${range.from}:${range.to}`} from={range.from} to={range.to} today={today} fromLabel={t("From")} toLabel={t("To")} />
        {Object.entries(keep).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <button className="tt-button" type="submit">
          {t("Apply")}
        </button>
      </form>
      <form action={syncAllAction} className="range" title={lastSync ? t("Last sync {when}", { when: dubaiSync ?? lastSync }) : t("Never synced")}>
        <input type="hidden" name="back" value={basePath} />
        <span className="muted">{t("Last sync {when}", { when: lastSync ? (dubaiSync ?? formatDateTime(lastSync)) : t("never") })}</span>
        <button className="tt-button tt-button-ghost" type="submit">
          {t("Sync all now")}
        </button>
      </form>
      <ExportMenu range={range} locale={locale} t={t} />
    </div>
  );
}
