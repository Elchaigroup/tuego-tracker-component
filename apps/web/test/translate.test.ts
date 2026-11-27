import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { mergeTranslation } = await import("@/server/agent/translate");

describe("mergeTranslation", () => {
  const original = {
    headline: "Spend with no enquiries",
    health: "poor",
    recommendations: [{ id: "R1", title: "Pause LinkedIn B", priority: 1, effort: "low", campaign: "B | HR workflow" }],
    experiments: [{ hypothesis: "Shorter form", durationDays: 14 }],
  };

  it("takes the translated prose but keeps codes, numbers and names from the original", () => {
    const translated = {
      headline: "Spesa senza richieste",
      health: "scarso",
      recommendations: [{ id: "R9", title: "Metti in pausa LinkedIn B", priority: 3, effort: "bassa", campaign: "B | flusso HR" }],
      experiments: [{ hypothesis: "Modulo più corto", durationDays: 99 }],
    };
    expect(mergeTranslation(original, translated)).toEqual({
      headline: "Spesa senza richieste",
      health: "poor",
      recommendations: [{ id: "R1", title: "Metti in pausa LinkedIn B", priority: 1, effort: "low", campaign: "B | HR workflow" }],
      experiments: [{ hypothesis: "Modulo più corto", durationDays: 14 }],
    });
  });

  it("falls back to the original where the translation is missing or empty", () => {
    const merged = mergeTranslation(original, { headline: " ", recommendations: [] });
    expect(merged).toEqual(original);
  });
});
