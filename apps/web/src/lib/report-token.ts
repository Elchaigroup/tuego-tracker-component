import { createHmac, timingSafeEqual } from "node:crypto";
import type { DateRange } from "@tuego/core";
import type { Locale } from "@tuego/ui";

// The PDF route renders /report in a headless browser on the server. That browser has no sign-in, so the
// route gives it a signed link that is valid for two minutes and only for the requested period and language.
// Without a valid token, /report needs a signed-in reviewer like every other page.

const TTL_MS = 2 * 60_000;

function secret(): string {
  const s = process.env.AUTH_SECRET;
  if (!s) throw new Error("AUTH_SECRET is not set");
  return s;
}

const sign = (payload: string) => createHmac("sha256", secret()).update(`report:${payload}`).digest("base64url");

// The brand is part of the signature, so a link for one brand's report cannot open another's.
const payload = (range: DateRange, lang: Locale, exp: string, brand: string) => `${range.from}|${range.to}|${lang}|${exp}${brand === "tuego" ? "" : `|${brand}`}`;

export function reportToken(range: DateRange, lang: Locale, now = Date.now(), brand = "tuego"): { exp: string; token: string } {
  const exp = String(now + TTL_MS);
  return { exp, token: sign(payload(range, lang, exp, brand)) };
}

export function validReportToken(range: DateRange, lang: Locale, exp: string | undefined, token: string | undefined, now = Date.now(), brand = "tuego"): boolean {
  if (!exp || !token || !/^\d+$/.test(exp) || Number(exp) < now) return false;
  const expected = Buffer.from(sign(payload(range, lang, exp, brand)));
  const given = Buffer.from(token);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** Period and language from query parameters. Defaults to the last 30 days in English. */
export function parseReportParams(sp: { from?: string; to?: string; days?: string; lang?: string }, fallback: () => DateRange): { range: DateRange; lang: Locale } {
  const isDate = (v?: string) => Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v));
  const range = isDate(sp.from) && isDate(sp.to) && sp.from! <= sp.to! ? { from: sp.from!, to: sp.to! } : fallback();
  return { range, lang: sp.lang === "it" ? "it" : "en" };
}
