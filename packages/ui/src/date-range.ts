/** Clamps a picked range: both dates are today at the latest, and the end is never before the start. */
export function clampRange(from: string, to: string, today: string): { from: string; to: string } {
  const start = from > today ? today : from;
  const end = to > today ? today : to;
  return { from: start, to: end < start ? start : end };
}
