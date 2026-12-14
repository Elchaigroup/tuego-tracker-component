import { pctChange, type Translate } from "@tuego/ui";
import type { Platform } from "@tuego/core";
import type { changeBasis, Figure } from "@/server/reporting";

type Basis = Awaited<ReturnType<typeof changeBasis>>;
type Range = { from: string; to: string };

/**
 * Words for the change badges, the same on every page: what each badge measures (growth since launch, with the total and
 * the launch day's figure) for its tooltip, why a badge has nothing to show, and the line above the cards that
 * separates the period's totals from what the badges measure.
 */
export function changeWords(basis: Basis, range: Range, t: Translate, locale: string) {
  const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(locale === "it" ? "it-IT" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const span = (r: Range) => (r.from === r.to ? day(r.from) : `${day(r.from)} – ${day(r.to)}`);
  const w = basis.windows;
  const why = basis.why
    ? basis.why.reason === "no_ads_yet"
      ? t("No ads have run yet, so there is no growth since launch to show.")
      : t("Launched {launch}, after the end of this period.", { launch: day(basis.why.launch!) })
    : null;

  /** Growth since launch, null when there is nothing to measure it from. */
  const delta = (current: number | null, previous: number | null) => (w ? pctChange(current, previous) : null);

  /**
   * The tooltip of one badge: the total since the figure's first recorded day and that day's own figure, or why there is
   * none. `figure` (and `platform`) pick that day; without them it is the brand's launch day.
   */
  const note = (format: (v: number) => string, current: number | null, previous: number | null, figure?: Figure, platform?: Platform): string => {
    if (!w) return why!;
    if (!current) return t("Nothing recorded yet, so there is no growth to show.");
    const start = (figure && basis.startOf(figure, platform)) || w.launch;
    const both = t(start === w.launch ? "Since launch {since}: {curValue} · launch day {launch}: {prevValue}" : "Since first recorded {since}: {curValue} · first day {launch}: {prevValue}", {
      since: span({ from: start, to: w.current.to }),
      curValue: current == null ? "—" : format(current),
      launch: day(start),
      prevValue: previous == null ? "—" : format(previous),
    });
    if (previous === 0 || previous == null) return `${both} · ${t("nothing recorded yet to measure growth from")}`;
    return both;
  };

  /** The line above the cards: what the totals cover, and what the badges measure. */
  const line = [
    t("Totals: {period}", { period: span(range) }),
    w ? t("badges: growth since launch on {launch}, each figure from its first recorded day (total to date against that day)", { launch: day(w.launch) }) : why!,
    t("hover a badge for both values"),
    t("Dubai enquiry dates"),
  ].join(" · ");

  return { delta, note, line };
}
