"use client";

import { useEffect } from "react";
import { count, visitTags } from "./visit";

/** Counts a visit to a careers page that has no form. */
export function VisitCounter() {
  useEffect(() => count("visit", visitTags()), []);
  return null;
}
