import { pctChange, type Translate } from "@tuego/ui";
import type { changeBasis } from "@/server/reporting";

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

  /** The tooltip of one badge: the total since launch and the launch day's figure, or why there is none. */
  const note = (format: (v: number) => string, current: number | null, previous: number | null): string => {
    if (!w) return why!;
    const both = t("Since launch {since}: {curValue} · launch day {launch}: {prevValue}", {
      since: span(w.current),
      curValue: current == null ? "—" : format(current),
      launch: day(w.launch),
      prevValue: previous == null ? "—" : format(previous),
    });
    if (previous === 0 || previous == null) return `${both} · ${t("nothing on the launch day to measure growth from")}`;
    return both;
  };

  /** The line above the cards: what the totals cover, and what the badges measure. */
  const line = [
    t("Totals: {period}", { period: span(range) }),
    w ? t("badges: growth since launch on {launch} (total {since} against the launch day)", { launch: day(w.launch), since: span(w.current) }) : why!,
    t("hover a badge for both values"),
    t("Dubai enquiry dates"),
  ].join(" · ");

  return { delta, note, line };
}
