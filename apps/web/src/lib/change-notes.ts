import { pctChange, type Translate } from "@tuego/ui";
import type { changeBasis } from "@/server/reporting";

type Basis = Awaited<ReturnType<typeof changeBasis>>;
type Range = { from: string; to: string };

/**
 * Words for the change badges, the same on every page: what each badge compares (both windows and their values) for
 * its tooltip, why a badge has nothing to compare, and the line above the cards that separates the period's totals
 * from what the changes compare.
 */
export function changeWords(basis: Basis, range: Range, t: Translate, locale: string) {
  const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(locale === "it" ? "it-IT" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const span = (r: Range) => (r.from === r.to ? day(r.from) : `${day(r.from)} – ${day(r.to)}`);
  const w = basis.windows;
  const why = basis.why
    ? basis.why.reason === "today_only"
      ? t("Today isn't complete yet, so there is nothing to compare.")
      : basis.why.launch
        ? t("Launched {launch}: a change needs at least two complete days since launch.", { launch: day(basis.why.launch) })
        : t("No complete days with ads to compare yet.")
    : null;

  /** The change between the two windows, null when there is nothing to compare. */
  const delta = (current: number | null, previous: number | null) => (w ? pctChange(current, previous) : null);

  /** The tooltip of one badge: both windows with their values, or why there is no change. */
  const note = (format: (v: number) => string, current: number | null, previous: number | null): string => {
    if (!w) return why!;
    const both = t("{cur}: {curValue} · {prev}: {prevValue}", {
      cur: span(w.current),
      curValue: current == null ? "—" : format(current),
      prev: span(w.previous),
      prevValue: previous == null ? "—" : format(previous),
    });
    if (previous === 0 || previous == null) return `${both} · ${t("nothing in {prev} to compare with", { prev: span(w.previous) })}`;
    return both;
  };

  /** The line above the cards: what the totals cover, and what the changes compare. */
  const line = [
    t("Totals: {period}", { period: span(range) }),
    w
      ? w.launch
        ? t("changes: {cur} vs {prev}, complete days since launch on {launch}", { cur: span(w.current), prev: span(w.previous), launch: day(w.launch) })
        : t("changes: {cur} vs {prev}, complete days", { cur: span(w.current), prev: span(w.previous) })
      : why!,
    ...(w?.todayLeftOut ? [t("today is left out of changes until it ends")] : []),
    t("hover a change for both values"),
    t("Dubai enquiry dates"),
  ].join(" · ");

  return { delta, note, line };
}
