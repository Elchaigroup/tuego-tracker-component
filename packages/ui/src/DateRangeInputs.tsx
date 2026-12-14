"use client";

import { useState } from "react";

/**
 * "From" and "To" date inputs for a GET form. The start can be today at the latest, and the end
 * is the start or later: picking a start after the end moves the end up to it.
 */
export function DateRangeInputs({
  from,
  to,
  today,
  toMax,
  fromLabel,
  toLabel,
  className,
  labelled = false,
}: {
  from?: string;
  to?: string;
  /** Today's date (YYYY-MM-DD) in the reporting time zone, from the server. */
  today: string;
  /** Optional latest end date. */
  toMax?: string;
  fromLabel: string;
  toLabel: string;
  className?: string;
  /** Wrap each input in a visible <label>, as the enquiry filters do; otherwise use aria-label. */
  labelled?: boolean;
}) {
  const [start, setStart] = useState(from ?? "");
  const [end, setEnd] = useState(to ?? "");

  const pickStart = (v: string) => {
    const next = v && v > today ? today : v;
    setStart(next);
    if (next && end && end < next) setEnd(next);
  };
  const pickEnd = (v: string) => setEnd(v && start && v < start ? start : v);

  const fromInput = (
    <input type="date" name="from" className={className} value={start} max={today} onChange={(e) => pickStart(e.target.value)} aria-label={labelled ? undefined : fromLabel} />
  );
  const toInput = (
    <input type="date" name="to" className={className} value={end} min={start || undefined} max={toMax} onChange={(e) => pickEnd(e.target.value)} aria-label={labelled ? undefined : toLabel} />
  );
  if (!labelled) return <>{fromInput}{toInput}</>;
  return (
    <>
      <label>
        {fromLabel}
        {fromInput}
      </label>
      <label>
        {toLabel}
        {toInput}
      </label>
    </>
  );
}
