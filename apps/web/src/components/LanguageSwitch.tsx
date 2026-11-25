import { LOCALES, type Locale } from "@tuego/ui";
import { setLanguageAction } from "@/app/lang-actions";

/** EN / IT pill in the header. A plain form, so it works without client JavaScript too. */
export function LanguageSwitch({ locale, label }: { locale: Locale; label: string }) {
  return (
    <form action={setLanguageAction} className="chips lang-switch" aria-label={label}>
      {LOCALES.map((l) => (
        <button key={l.code} type="submit" name="lang" value={l.code} aria-pressed={l.code === locale} lang={l.code}>
          {l.label}
        </button>
      ))}
    </form>
  );
}
