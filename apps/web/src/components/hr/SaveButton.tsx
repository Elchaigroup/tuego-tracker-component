"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";

export function SaveButton({ children, className = "hr-btn green", confirm }: { children: ReactNode; className?: string; confirm?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending} onClick={confirm ? (e) => { if (!window.confirm(confirm)) e.preventDefault(); } : undefined}>
      {pending ? "Saving…" : children}
    </button>
  );
}
