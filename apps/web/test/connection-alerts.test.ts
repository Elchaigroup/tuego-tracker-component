import { beforeAll, describe, expect, it } from "vitest";
import { alertsFor, needsReconnect } from "@/server/connection-alerts";

type Conn = Parameters<typeof alertsFor>[2][number];
const conn = (platform: Conn["platform"], extra: Partial<Conn> = {}): Conn =>
  ({ platform, accountId: "1", accessTokenEnc: "enc", refreshTokenEnc: null, tokenExpiresAt: null, refreshTokenExpiresAt: null, lastError: null, ...extra }) as Conn;
const now = Date.parse("2026-12-12T09:00:00Z");

describe("connection alerts", () => {
  beforeAll(() => {
    for (const k of ["META", "MICROSOFT_ADS", "TIKTOK", "LINKEDIN", "GOOGLE_ADS"]) process.env[`${k}_ENABLED`] = "true";
  });

  it("tells a lost login from a passing hiccup", () => {
    expect(needsReconnect("microsoft_ads API 400 for https://login.microsoftonline.com/common/oauth2/v2.0/token")).toBe(true);
    expect(needsReconnect("TikTok API error 40105: Access token is invalid")).toBe(true);
    expect(needsReconnect('meta API 400: {"error":{"message":"Error validating access token","code": 190}}')).toBe(true);
    expect(needsReconnect("Access token expired and no refresh token is stored. Reconnect in Settings.")).toBe(true);
    expect(needsReconnect("fetch failed")).toBe(false);
    expect(needsReconnect("google_ads API 503 for https://googleads.googleapis.com/v21/customers/1/googleAds:searchStream")).toBe(false);
    expect(needsReconnect(null)).toBe(false);
  });

  it("flags what needs someone, most urgent first, and nothing for healthy or unconnected platforms", () => {
    const alerts = alertsFor("nfc", "NFC", [
      conn("meta", { lastError: "fetch failed" }),
      conn("microsoft_ads", { lastError: "microsoft_ads API 400 for https://login.microsoftonline.com/common/oauth2/v2.0/token", refreshTokenEnc: "r" }),
      conn("linkedin", { refreshTokenEnc: "r", refreshTokenExpiresAt: "2026-12-15T00:00:00Z" }),
      conn("google_ads", { accountId: null }),
      conn("tiktok", { accessTokenEnc: null }),
    ], now);
    expect(alerts.map((a) => [a.platform, a.kind])).toEqual([
      ["microsoft_ads", "reconnect"],
      ["google_ads", "choose_account"],
      ["linkedin", "expiring"],
      ["meta", "failing"],
    ]);
    expect(alerts[0]).toMatchObject({ brandId: "nfc", brandName: "NFC" });
    expect(alertsFor("tuego", "TUEGO", [conn("meta"), conn("tiktok")], now)).toEqual([]);
  });

  it("asks for a reconnect once a login has run out, and leaves Meta's self-renewing token alone", () => {
    expect(alertsFor("tuego", "TUEGO", [conn("linkedin", { tokenExpiresAt: "2026-12-01T00:00:00Z" })], now)[0]!.kind).toBe("reconnect");
    expect(alertsFor("tuego", "TUEGO", [conn("meta", { tokenExpiresAt: "2026-12-13T00:00:00Z" })], now)).toEqual([]);
  });

  it("asks to reconnect LinkedIn for CAV, which reports it again", () => {
    expect(alertsFor("cav", "Center AI Vision", [conn("linkedin", { lastError: "token expired" })], now).map((a) => [a.platform, a.kind])).toEqual([["linkedin", "reconnect"]]);
  });

  it("warns when a healthy connection's data stops updating, which means the automatic sync has stopped", () => {
    const fresh = { meta: "2026-12-12T08:55:00Z", tiktok: "2026-12-12T07:00:00Z" } as const;
    const alerts = alertsFor("tuego", "TUEGO", [conn("meta"), conn("tiktok"), conn("linkedin", { connectedAt: "2026-12-12T08:50:00Z" })], now, fresh);
    expect(alerts.map((a) => [a.platform, a.kind, a.lastSync])).toEqual([["tiktok", "stale", "2026-12-12T07:00:00Z"]]);
  });

  it("shows a request limit as a pause until the platform's time, never as a reconnect", () => {
    const err = "rate_limited until 2026-12-13T08:00:00.000Z: google_ads API 429 for https://googleads.googleapis.com/v26/customers/1/googleAds:searchStream";
    expect(needsReconnect(err)).toBe(false);
    expect(alertsFor("cav", "CAV", [conn("google_ads", { lastError: err })], now)).toEqual([expect.objectContaining({ kind: "limited", expiresAt: "2026-12-13T08:00:00.000Z" })]);
    // Once the time has passed, nothing shows until the next sync says otherwise.
    expect(alertsFor("cav", "CAV", [conn("google_ads", { lastError: err })], Date.parse("2026-12-13T09:00:00Z"))).toEqual([]);
  });

  it("ignores a single failed run when the platform synced a moment ago, and flags it once failures go on", () => {
    const meta = conn("meta", { lastError: "fetch failed" });
    expect(alertsFor("nfc", "NFC", [meta], now, { meta: "2026-12-12T08:55:00Z" })).toEqual([]);
    expect(alertsFor("nfc", "NFC", [meta], now, { meta: "2026-12-12T08:30:00Z" }).map((a) => a.kind)).toEqual(["failing"]);
  });

  it("treats a platform's own outage as nothing to reconnect, and a partial sync as a notice", () => {
    const outage = "meta API 400: Service temporarily unavailable for https://graph.facebook.com/v24.0/act_1/insights?level=ad";
    expect(needsReconnect(outage)).toBe(false);
    expect(needsReconnect("microsoft_ads API 400: invalid_grant for https://login.microsoftonline.com/common/oauth2/v2.0/token")).toBe(true);
    const old = { meta: "2026-12-12T08:00:00Z" };
    expect(alertsFor("tuego", "TUEGO", [conn("meta", { lastError: outage })], now, old).map((a) => a.kind)).toEqual(["outage"]);
    expect(alertsFor("tuego", "TUEGO", [conn("meta", { lastError: "partial: the platform answered spend, impressions and clicks only" })], now, { meta: "2026-12-12T08:58:00Z" }).map((a) => a.kind)).toEqual(["partial"]);
  });
});
