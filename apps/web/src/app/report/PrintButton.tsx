"use client";

/** Screen-only button that opens the browser's print dialog (print or save as PDF). Hidden when printing. */
export function PrintButton({ label }: { label: string }) {
  return (
    <button type="button" className="rp-print-button" onClick={() => window.print()}>
      {label}
    </button>
  );
}
