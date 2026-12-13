"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/** Pages showing synced figures; pages for writing (Ask, Settings, an open enquiry) are never refreshed under someone's hands. */
const LIVE = ["/", "/ads", "/insights", "/enquiries"];
const EVERY_MS = 60_000;

/**
 * Keeps an open page current: reloads its data every minute while the tab is visible, and at once when someone comes
 * back to a tab left open (the sync runs every few minutes, so a page loaded last night must not show last night's
 * figures). Skips a beat while someone is typing or has a menu open.
 */
export function AutoRefresh() {
  const router = useRouter();
  const path = usePathname();
  const last = useRef(0);
  useEffect(() => {
    if (!LIVE.includes(path)) return;
    last.current = Date.now();
    const busy = () => {
      const el = document.activeElement;
      return (el instanceof HTMLElement && el.matches("input, textarea, select, [contenteditable]")) || document.querySelector("details[open]") !== null;
    };
    const refresh = (force = false) => {
      if (document.visibilityState !== "visible" || (!force && busy())) return;
      last.current = Date.now();
      router.refresh();
    };
    const tick = setInterval(() => refresh(), EVERY_MS);
    const back = () => {
      if (Date.now() - last.current > 30_000) refresh(true);
    };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => {
      clearInterval(tick);
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
    };
  }, [path, router]);
  return null;
}
