"use client";

import { useFormStatus } from "react-dom";

export function SubmitButton({ label, pending, className = "tt-button" }: { label: string; pending: string; className?: string }) {
  const { pending: busy } = useFormStatus();
  return (
    <button className={className} type="submit" disabled={busy} aria-busy={busy}>
      {busy ? pending : label}
    </button>
  );
}
