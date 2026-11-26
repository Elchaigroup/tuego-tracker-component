import type { Translate } from "@tuego/ui";

/** A failed run's error in words a manager can act on. */
export function agentErrorText(t: Translate, error: string | null): string {
  const e = error ?? "";
  if (/credit balance/i.test(e)) return t("The Claude API account has no credit left. Add credit in the Anthropic Console (Plans & Billing), then try again.");
  if (/ANTHROPIC_API_KEY/.test(e)) return t("The Claude API key is not set on the server.");
  if (/Interrupted/.test(e)) return t("Interrupted (server restarted). Run it again.");
  if (/overloaded|rate.?limit|529|429/i.test(e)) return t("Claude is busy right now. Try again in a few minutes.");
  return t("The agent could not finish: {error}", { error: e });
}

/** Per million tokens, USD, list price. Cached input costs less, so this is an upper bound. */
const PRICES: Record<string, [number, number]> = {
  "claude-opus-5-5": [4, 20],
  "claude-sonnet-5-5": [2, 10],
  "claude-haiku-5-5": [0.1, 0.5],
};

export function costEstimate(model: string, inputTokens: number, outputTokens: number): string | null {
  const p = PRICES[model];
  if (!p || inputTokens + outputTokens === 0) return null;
  const usd = (inputTokens * p[0] + outputTokens * p[1]) / 1e6;
  return usd < 0.01 ? "< $0.01" : `$${usd.toFixed(2)}`;
}
