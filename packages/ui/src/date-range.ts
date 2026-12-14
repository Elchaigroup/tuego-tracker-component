/** Clamps a picked range: the start is never after `today`, and the end is never before the start. */
export function clampRange(from: string, to: string, today: string): { from: string; to: string } {
  const start = from > today ? today : from;
  return { from: start, to: to < start ? start : to };
}
