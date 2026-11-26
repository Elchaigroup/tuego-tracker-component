import { describe, expect, it } from "vitest";
import { DICTIONARIES, englishT, makeTranslate, translatorFor } from "./i18n";
import { LABELS } from "@tuego/core";

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("translate", () => {
  it("falls back to English and fills placeholders", () => {
    const t = makeTranslate({ "{n} enquiries": "{n} richieste" });
    expect(t("{n} enquiries", { n: 6 })).toBe("6 richieste");
    expect(t("Not in the dictionary")).toBe("Not in the dictionary");
    expect(englishT("Spent {amount}", { amount: "AED 10" })).toBe("Spent AED 10");
    expect(translatorFor("en")("Overview")).toBe("Overview");
    expect(translatorFor("it")("Overview")).toBe("Panoramica");
  });

  it("every Italian entry is filled in and keeps the same placeholders", () => {
    for (const [en, it] of Object.entries(DICTIONARIES.it)) {
      expect(it.trim(), `empty Italian for "${en}"`).not.toBe("");
      expect(placeholders(it), `placeholders differ for "${en}"`).toEqual(placeholders(en));
    }
  });

  it("translates every label the app shows from core", () => {
    const t = translatorFor("it");
    const keep = new Set(Object.values(LABELS.platform) as string[]);
    for (const group of Object.values(LABELS) as Record<string, string>[]) {
      for (const label of Object.values(group)) {
        if (keep.has(label) || /^[\d\s+–-]+$/.test(label)) continue;
        expect(label in DICTIONARIES.it, `no Italian for label "${label}"`).toBe(true);
        expect(t(label)).toBeTruthy();
      }
    }
  });
});

describe("Italian dictionaries", () => {
  it("never translate the same English text two different ways", async () => {
    const parts = await Promise.all([import("./locales/it/shell"), import("./locales/it/ui"), import("./locales/it/app"), import("./locales/it/admin"), import("./locales/it/report"), import("./locales/it/export"), import("./locales/it/agent")]);
    const seen = new Map<string, string>();
    for (const part of parts)
      for (const dict of Object.values(part) as Record<string, string>[])
        for (const [en, it] of Object.entries(dict)) {
          if (seen.has(en)) expect(it, `"${en}" is translated two ways`).toBe(seen.get(en));
          seen.set(en, it);
        }
  });

  it("uses the part before | as the English text", () => {
    expect(englishT("Qualified|count")).toBe("Qualified");
    expect(translatorFor("it")("Qualified|count")).toBe("Qualificati");
    expect(translatorFor("it")("Qualified")).toBe("Qualificato");
    expect(translatorFor("it")("Active|campaign")).toBe("Attiva");
  });
});
