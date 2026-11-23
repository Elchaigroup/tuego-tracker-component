import type { DateRange } from "@tuego/core";
import { num, requestJson } from "./http";
import type { FetchLike } from "./types";

// Google Analytics 4 Data API, read-only, through a service account.
// Grant access by adding the service account's email as a Viewer on the GA4 property.

export const GA4_SCOPE = "https://www.googleapis.com/auth/analytics.readonly";

export interface ServiceAccountKey {
  client_email: string;
  private_key: string;
  token_uri?: string;
}

export interface Ga4Config {
  propertyId: string;
  serviceAccount: ServiceAccountKey;
  fetch?: FetchLike;
}

/** One day of site traffic for one campaign / source / medium / ad content combination. */
export interface SiteTrafficRow {
  date: string; // YYYY-MM-DD
  utmCampaign: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmContent: string | null;
  sessions: number;
  engagedSessions: number;
  totalUsers: number;
  keyEvents: number;
}

export interface AnalyticsConnector {
  readonly source: "ga4";
  /** Checks the service account can read the property; returns its display name. */
  checkAccess(): Promise<{ propertyName: string }>;
  fetchDailyTraffic(range: DateRange): Promise<SiteTrafficRow[]>;
}

// Portable base64 helpers (browser, Node, edge): no Buffer.
const toB64 = (bytes: Uint8Array) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""));
const fromB64 = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const b64url = (data: ArrayBuffer | string) =>
  toB64(typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** Parses a service-account JSON key given as raw JSON or base64-encoded JSON. */
export function parseServiceAccountKey(raw: string): ServiceAccountKey {
  const text = raw.trim().startsWith("{") ? raw : new TextDecoder().decode(fromB64(raw.trim()));
  const key = JSON.parse(text) as ServiceAccountKey;
  if (!key.client_email || !key.private_key) throw new Error("Service account key needs client_email and private_key");
  return key;
}

async function signJwt(key: ServiceAccountKey, scope: string, now = Math.floor(Date.now() / 1000)): Promise<string> {
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(
    JSON.stringify({ iss: key.client_email, scope, aud: key.token_uri ?? "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }),
  );
  const pem = key.private_key.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const cryptoKey = await crypto.subtle.importKey("pkcs8", fromB64(pem), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", cryptoKey, new TextEncoder().encode(`${header}.${claims}`));
  return `${header}.${claims}.${b64url(sig)}`;
}

const notSet = (v: string | undefined) => (!v || v === "(not set)" || v === "(direct)" || v === "(none)" ? null : v);

export function createGa4Connector(config: Ga4Config): AnalyticsConnector {
  const f = config.fetch ?? fetch;
  const property = config.propertyId.replace(/^properties\//, "");
  let cached: { token: string; until: number } | null = null;

  async function token(): Promise<string> {
    if (cached && cached.until > Date.now() + 60_000) return cached.token;
    const assertion = await signJwt(config.serviceAccount, GA4_SCOPE);
    const data = await requestJson<{ access_token: string; expires_in: number }>(f, "ga4", config.serviceAccount.token_uri ?? "https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }).toString(),
    });
    cached = { token: data.access_token, until: Date.now() + data.expires_in * 1000 };
    return data.access_token;
  }

  const auth = async () => ({ Authorization: `Bearer ${await token()}`, "Content-Type": "application/json" });

  return {
    source: "ga4",

    async checkAccess() {
      const meta = await requestJson<{ name?: string }>(f, "ga4", `https://analyticsdata.googleapis.com/v1beta/properties/${property}/metadata`, {
        headers: await auth(),
      });
      return { propertyName: meta.name ?? `properties/${property}` };
    },

    async fetchDailyTraffic(range) {
      type Report = { rows?: { dimensionValues: { value: string }[]; metricValues: { value: string }[] }[]; rowCount?: number };
      const out: SiteTrafficRow[] = [];
      const limit = 10000;
      for (let offset = 0; offset < 500000; offset += limit) {
        const report = await requestJson<Report>(f, "ga4", `https://analyticsdata.googleapis.com/v1beta/properties/${property}:runReport`, {
          method: "POST",
          headers: await auth(),
          body: JSON.stringify({
            dateRanges: [{ startDate: range.from, endDate: range.to }],
            dimensions: [{ name: "date" }, { name: "sessionCampaignName" }, { name: "sessionSource" }, { name: "sessionMedium" }, { name: "sessionManualAdContent" }],
            metrics: [{ name: "sessions" }, { name: "engagedSessions" }, { name: "totalUsers" }, { name: "keyEvents" }],
            limit,
            offset,
          }),
        });
        for (const r of report.rows ?? []) {
          const [d, campaign, source, medium, content] = r.dimensionValues.map((v) => v.value);
          const [sessions, engaged, users, keyEvents] = r.metricValues.map((v) => num(v.value));
          out.push({
            date: `${d!.slice(0, 4)}-${d!.slice(4, 6)}-${d!.slice(6, 8)}`,
            utmCampaign: notSet(campaign),
            utmSource: notSet(source),
            utmMedium: notSet(medium),
            utmContent: notSet(content),
            sessions: sessions ?? 0,
            engagedSessions: engaged ?? 0,
            totalUsers: users ?? 0,
            keyEvents: keyEvents ?? 0,
          });
        }
        if ((report.rows?.length ?? 0) < limit) break;
      }
      return out;
    },
  };
}
