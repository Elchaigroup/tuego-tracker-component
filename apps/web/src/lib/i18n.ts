import { cookies } from "next/headers";
import { translatorFor, type Locale, type Translate } from "@tuego/ui";

export const LANG_COOKIE = "tt_lang";

/** The reader's language, from the cookie the EN / IT switch sets. English by default. */
export async function getLocale(): Promise<Locale> {
  return (await cookies()).get(LANG_COOKIE)?.value === "it" ? "it" : "en";
}

export async function getT(): Promise<{ locale: Locale; t: Translate }> {
  const locale = await getLocale();
  return { locale, t: translatorFor(locale) };
}
