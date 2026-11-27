import { beforeAll, describe, expect, it } from "vitest";
import { parseReportParams, reportToken, validReportToken } from "@/lib/report-token";

beforeAll(() => {
  process.env.AUTH_SECRET ??= "test-secret-for-report-links";
});

describe("signed report links for the PDF renderer", () => {
  const range = { from: "2026-11-01", to: "2026-11-25" };
  const now = Date.parse("2026-11-26T10:00:00Z");

  it("accepts its own token for the same period and language, within two minutes", () => {
    const { exp, token } = reportToken(range, "it", now);
    expect(validReportToken(range, "it", exp, token, now + 60_000)).toBe(true);
  });

  it("rejects an expired, altered or missing token", () => {
    const { exp, token } = reportToken(range, "it", now);
    expect(validReportToken(range, "it", exp, token, now + 3 * 60_000)).toBe(false);
    expect(validReportToken({ ...range, from: "2026-01-01" }, "it", exp, token, now)).toBe(false);
    expect(validReportToken(range, "en", exp, token, now)).toBe(false);
    expect(validReportToken(range, "it", String(Number(exp) + 60_000), token, now)).toBe(false);
    expect(validReportToken(range, "it", undefined, undefined, now)).toBe(false);
    expect(validReportToken(range, "it", exp, `${token}x`, now)).toBe(false);
    // A link signed for one brand does not open another brand's report.
    const cav = reportToken(range, "it", now, "cav");
    expect(validReportToken(range, "it", cav.exp, cav.token, now, "cav")).toBe(true);
    expect(validReportToken(range, "it", cav.exp, cav.token, now)).toBe(false);
    expect(validReportToken(range, "it", exp, token, now, "cav")).toBe(false);
  });

  it("reads the period and language from the query, with safe defaults", () => {
    const fallback = () => ({ from: "2026-10-27", to: "2026-11-25" });
    expect(parseReportParams({ from: "2026-11-01", to: "2026-11-25", lang: "it" }, fallback)).toEqual({ range, lang: "it" });
    expect(parseReportParams({ from: "2026-11-25", to: "2026-11-01", lang: "fr" }, fallback)).toEqual({ range: fallback(), lang: "en" });
    expect(parseReportParams({ from: "x' or 1=1", to: "2026-11-25" }, fallback).range).toEqual(fallback());
  });
});
