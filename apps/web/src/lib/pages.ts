/** Page numbers to show: always the first and last, the current one and its neighbours, with gaps as null. */
export function pageNumbers(current: number, total: number): (number | null)[] {
  const keep = new Set([1, total, current - 1, current, current + 1].filter((p) => p >= 1 && p <= total));
  const sorted = [...keep].sort((a, b) => a - b);
  const out: (number | null)[] = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1]! > 1) out.push(p - sorted[i - 1]! === 2 ? p - 1 : null);
    out.push(p);
  });
  return out;
}

/** A path back to the enquiries list, or null. Only /enquiries itself, never another site. */
export function listPath(value: FormDataEntryValue | null): string | null {
  const s = typeof value === "string" ? value : "";
  if (!/^\/enquiries(\?[^#]*)?$/.test(s)) return null;
  const url = new URL(s, "http://x");
  for (const k of ["removed", "restored", "notice"]) url.searchParams.delete(k);
  const q = url.searchParams.toString();
  return q ? `/enquiries?${q}` : "/enquiries";
}
