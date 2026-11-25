// Translation, gettext-style: the English text is the key, so a string with no translation simply stays English.
// When one English word needs two Italian forms, add a context after "|" ("Qualified|count"); English shows the
// part before the "|".
// Components take an optional `t`; without one they render English.
import { IT } from "./locales/it";

export type Locale = "en" | "it";
export const LOCALES: { code: Locale; label: string }[] = [
  { code: "en", label: "EN" },
  { code: "it", label: "IT" },
];

export type Translate = (text: string, vars?: Record<string, string | number>) => string;
export type Dictionary = Record<string, string>;

/** Look up `text`, then fill {name} placeholders from `vars`. */
export function makeTranslate(dict: Dictionary = {}): Translate {
  return (text, vars) => {
    const s = dict[text] ?? text.split("|")[0]!;
    return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s;
  };
}

/** English: returns the text as written, placeholders filled. */
export const englishT: Translate = makeTranslate();

export const DICTIONARIES: Record<Locale, Dictionary> = { en: {}, it: IT };

export function translatorFor(locale: Locale): Translate {
  return locale === "en" ? englishT : makeTranslate(DICTIONARIES[locale]);
}
