"use client";

import { usePathname } from "next/navigation";
import { setBrandAction } from "@/app/brand-actions";

/** The brand name in the header, opening a menu of the other brands (same look as the Export menu). */
/** `addLabel` (admins, main tracker) adds "+ Add company" under the brands. */
export function BrandSwitch({ current, brands, label, addLabel }: { current: string; brands: { id: string; name: string }[]; label: string; addLabel?: string }) {
  const path = usePathname();
  const active = brands.find((b) => b.id === current) ?? brands[0]!;
  return (
    <details className="brand-switch">
      <summary aria-label={label}>{active.name}</summary>
      <form action={setBrandAction} className="export-panel brand-panel">
        <input type="hidden" name="path" value={path} />
        <span className="export-note">{label}</span>
        {brands.map((b) => (
          <button key={b.id} type="submit" name="brand" value={b.id} aria-pressed={b.id === current} className={b.id === current ? "brand-option brand-option-active" : "brand-option"}>
            {b.name}
          </button>
        ))}
        {addLabel && (
          <a href="/companies/new" className="brand-option brand-option-add">
            + {addLabel}
          </a>
        )}
      </form>
    </details>
  );
}
