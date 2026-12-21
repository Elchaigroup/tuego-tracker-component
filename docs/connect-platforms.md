# Connecting the ad platforms and GA4

## Current setup (2026-11-23)

| Item | Value |
|---|---|
| Tracker URL | https://tuego-tracker.200-141-4-102.sslip.io (also https://srv1855459.hstgr.cloud) |
| Google Cloud project | `elchai-ops` (Elchai Group org; the account was at its project limit, so the tracker shares this project) |
| APIs enabled | Google Analytics Data API, Google Ads API |
| Google Ads API access | **Explorer** (approved; 2,880 production operations a day) |
| GA4 service account | `tuego-tracker-ga4@elchai-ops.iam.gserviceaccount.com` (no Cloud roles; key on the server only) |
| Google Ads OAuth client | "TUEGO tracker - Google Ads" (Web), redirect `…/api/connect/google_ads/callback`; ID and secret on the server only |
| OAuth consent screen | elchai-ops, External, **In production** (unverified: the person connecting sees "Google hasn't verified this app" → Advanced → Continue). Home page and privacy link set to elchaigroup.com. |
| LinkedIn app | "TUEGO Campaign Tracker", app 265159199, Client ID `77sta2weh3ml56`, owned by Flavio E, linked to the Elchai Group page; redirect `…/api/connect/linkedin/callback` |

Secrets are never in git. Add or change one with `deploy/set-secret.sh NAME` (hidden input).


Accounts in scope (from Jasna's request, 2026-11-23), all read-only:

| Source | Account | Env var |
|---|---|---|
| Google Analytics 4 | TUEGO property `563713184` | `GA4_PROPERTY_ID` |
| Google Ads | TUEGO account `982-721-2174` | `GOOGLE_ADS_AD_ACCOUNT_ID` |
| LinkedIn Ads | Elchai Group account `560043888` | `LINKEDIN_AD_ACCOUNT_ID` |
| Meta | later | `META_AD_ACCOUNT_ID` |

The tracker reads campaign status, spend, impressions, clicks, video views and reported conversions from each ad platform's API, and sessions from GA4. Qualified enquiries come only from the tracker's own enquiry records. It asks for **read-only** scopes and never sends enquiry data or any personal data to an ad platform.

In the steps below, `TRACKER_URL` is where the tracker runs, for example `https://tracker.elchaigroup.com` (production) or `http://localhost:3210` (local). Register both redirect URIs if you want to test locally.

| Platform | Redirect URI | Scopes | Env vars |
|---|---|---|---|
| LinkedIn | `TRACKER_URL/api/connect/linkedin/callback` | `r_ads`, `r_ads_reporting` | `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET` |
| Google Ads | `TRACKER_URL/api/connect/google_ads/callback` | `https://www.googleapis.com/auth/adwords` | `GOOGLE_ADS_CLIENT_ID`, `GOOGLE_ADS_CLIENT_SECRET`, `GOOGLE_ADS_LOGIN_CUSTOMER_ID` (if via a manager) |
| Meta (off for now) | `TRACKER_URL/api/connect/meta/callback` | `ads_read` | `META_APP_ID`, `META_APP_SECRET`, `META_ENABLED=true` |
| GA4 | none: service account | `https://www.googleapis.com/auth/analytics.readonly` | `GA4_PROPERTY_ID`, `GA4_SERVICE_ACCOUNT_KEY` |
| Sign-in (not an ad platform) | `TRACKER_URL/api/auth/callback/google` | `openid email profile` | `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` |

After the credentials are in the environment, an **admin** opens **Settings → Ad platforms → Connect**, approves access, and (if they can see several ad accounts) picks the account to sync. The sync then runs every 30 minutes, covering the last 7 days plus today so far; **Sync now** runs it on demand.

---

## 1. LinkedIn: Marketing Developer Platform access

Who does it: someone who is an admin of the TUEGO (or Elchai Group) LinkedIn Page and has a role on the LinkedIn ad account.

1. Go to <https://www.linkedin.com/developers/apps> → **Create app**.
   - App name: e.g. "TUEGO Tracker".
   - LinkedIn Page: the company page the ads run from. A page admin must **verify** the app (Settings tab → Verify).
   - Logo and privacy policy URL (use the tracker's or Elchai Group's privacy page).
2. **Products** tab → request **Advertising API** (this is the Marketing Developer Platform).
   - Fill in the access form. Describe the use as: *"Read-only reporting on our own ad accounts: campaign and creative spend, impressions, clicks and conversions, joined with our own website enquiries. No ad management, no audience data, no personal data uploaded."*
   - Approval usually takes days to a few weeks. The **Development tier** covers reading a small number of ad accounts you have a role on, which is enough here. Standard tier is only needed if you later report on many accounts.
3. **Auth** tab:
   - Copy the **Client ID** and **Primary Client Secret** into `LINKEDIN_CLIENT_ID` and `LINKEDIN_CLIENT_SECRET`.
   - Under **Authorized redirect URLs**, add `TRACKER_URL/api/connect/linkedin/callback`.
   - Once Advertising API is approved, the OAuth scopes list shows `r_ads` and `r_ads_reporting`. The tracker asks for only these two.
4. In Campaign Manager, make sure the person who will click **Connect** has at least the **Viewer** role on the ad account.
5. Optional: if that person sees several ad accounts, set `LINKEDIN_AD_ACCOUNT_ID` (digits only) or choose it in Settings after connecting.
6. `LINKEDIN_API_VERSION` (default `202610`) sets the `LinkedIn-Version` header. LinkedIn retires each monthly version after about a year: move it forward at least once a year.

Token lifetime: access tokens last 60 days and are refreshed automatically with the refresh token, which lasts a year. Reconnect once a year (Settings shows the expiry).

**Tagging ads so enquiries match:** in Campaign Manager, give each ad's URL `utm_source=linkedin&utm_medium=paid_social`, a `utm_campaign` and a `utm_content`. The tracker matches `utm_campaign` to a campaign's **ID, name, or an override tag** set in Settings → Campaign matching, and `utm_content` to the creative's **ID or name**. LinkedIn does not let the tracker read sponsored posts (that needs `r_organization_social`), so it cannot read LinkedIn tags automatically: use LinkedIn's **dynamic UTM parameters** to insert the campaign ID as `utm_campaign` and the creative ID as `utm_content`, and matching needs no setup.

---

## 2. Google Ads: Cloud project access and OAuth client

Who does it: someone who can create a Google Cloud project for Elchai Group, plus (to authorise) a person with at least **Read-only** access to the TUEGO ad account `982-721-2174`.

### 2a. API access (per Google Cloud project)

Google retired developer tokens on **9 September 2026**. API access is now granted to the **Google Cloud project** whose OAuth client calls the API, and the old API Center in Google Ads no longer processes requests. ([Developer token](https://developers.google.com/google-ads/api/docs/api-policy/developer-token), [Access levels](https://developers.google.com/google-ads/api/docs/api-policy/access-levels), [New onboarding](https://developers.google.com/ads/blog/posts/2026/09/new-onboarding-experience-for-google-ads-api))

1. In Google Cloud Console, create (or pick) the project for the tracker, e.g. "tuego-tracker".
2. **APIs & Services → Library → Google Ads API → Enable.** This gives the project **Test** access, which cannot read real accounts.
3. On the **Google Ads API → Overview** page of the project, apply for **Explorer** access. Review is automated in most cases. Explorer allows about 2,880 operations a day against production accounts, far more than a sync every 30 minutes uses (about 3 operations each, roughly 150 a day). Basic or Standard are only needed for much heavier use.
4. Confirm the access level shown on that Overview page before connecting. A manager account is no longer required to get access.
5. `GOOGLE_ADS_DEVELOPER_TOKEN` is optional and ignored by Google; leave it empty for a new project. If the ad account is reached through a manager account, still set `GOOGLE_ADS_LOGIN_CUSTOMER_ID` to that manager's ID (digits only).

### 2b. OAuth client

1. In Google Cloud Console, create (or pick) a project, e.g. "tuego-tracker".
2. **APIs & Services → Library** → enable **Google Ads API**.
3. **OAuth consent screen** → User type **Internal** (only @elchaigroup.com accounts; no Google verification needed). App name "TUEGO Tracker".
4. **Credentials → Create credentials → OAuth client ID → Web application**:
   - Authorized redirect URI: `TRACKER_URL/api/connect/google_ads/callback`.
   - Copy the client ID and secret into `GOOGLE_ADS_CLIENT_ID` and `GOOGLE_ADS_CLIENT_SECRET`.
5. The person who clicks **Connect** needs at least **Read-only** access to `982-721-2174` (directly or through a manager account). The tracker only asks for the `adwords` scope and only runs read queries. The tracker asks for offline access, so Google returns a refresh token and syncs keep working without anyone signed in.
6. If the account picker in Settings does not list the TUEGO account (accounts reached only through a manager are not listed), set `GOOGLE_ADS_AD_ACCOUNT_ID` to its customer ID.

`GOOGLE_ADS_API_VERSION` (default `v26`) picks the API version. Google retires versions about a year after release and then rejects calls with "Version vNN is deprecated"; move it forward when that happens (v22 was blocked in November 2026).

**Tagging ads so enquiries match:** the tracker reads `utm_campaign` and `utm_content` from each ad's final URL and URL suffixes at every sync, so any tags work with no setup. For new campaigns the simplest is the account- or campaign-level **Final URL suffix**
`utm_source=google&utm_medium=cpc&utm_campaign={campaignid}&utm_content={creative}`.
`{campaignid}` and `{creative}` are Google's ValueTrack parameters for the campaign ID and ad ID, which the tracker matches exactly.

### 2c. Sign-in client (Auth.js)

This is separate from the Ads client, though it can live in the same Cloud project:

1. **Credentials → Create credentials → OAuth client ID → Web application** named "TUEGO Tracker sign-in".
2. Authorized redirect URI: `TRACKER_URL/api/auth/callback/google`.
3. Copy into `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET`. With an **Internal** consent screen only Elchai Group accounts can even reach the sign-in, and the tracker also checks the domain and the reviewer allowlist.

---

## 3. Google Analytics 4: service account (read-only)

GA4 uses a **service account** instead of an OAuth link: you create it once, and Jasna grants its email Viewer access on the property.

1. In Google Cloud Console (same project as the Ads client is fine): **APIs & Services → Library** → enable **Google Analytics Data API**.
2. **IAM & Admin → Service accounts → Create service account**, e.g. `tuego-tracker-ga4`. It needs **no** Cloud roles. Its email looks like `tuego-tracker-ga4@<project-id>.iam.gserviceaccount.com`. This is the email to send Jasna.
3. On the service account: **Keys → Add key → JSON**. A file downloads. Do not email it or commit it.
   - If your organisation blocks key creation (policy `iam.disableServiceAccountKeyCreation`), an org admin must allow it for this project.
4. Put the key in the tracker's secret store: locally, add `GA4_SERVICE_ACCOUNT_KEY=` followed by the base64 of the file (`base64 -i key.json`) to `apps/web/.env.local`; in production, add the same value as a **Vercel environment variable** (encrypted, marked Sensitive). Then delete the downloaded file.
5. Jasna: in GA4, **Admin → Property → Property access management → + → Add users**, enter the service account email, role **Viewer**, untick "Notify new users", **Add**.
6. In the tracker, **Settings → Google Analytics 4 → Sync now**. The card shows the service account email it is using.

What it reads: daily sessions, engaged sessions, users and key events by session campaign, source, medium and manual ad content. The dashboard adds GA4 sessions to each campaign and creative using the same `utm_campaign` / `utm_content` matching as enquiries.

---

## 4. Meta: app for the Marketing API (built, switched off)

Meta tagging is off for this release, so `META_ENABLED=false` by default. When you turn it on:

1. <https://developers.facebook.com/apps> → **Create app** → use case **Other** → type **Business**, and connect it to the Elchai Group **Business portfolio** (Business Manager).
2. Add the **Marketing API** product. For your own ad accounts, **Standard access** to `ads_read` is enough; Advanced access needs business verification and app review and is only required for accounts you do not own.
3. Add **Facebook Login for Business**. Under its settings, add **Valid OAuth Redirect URI** `TRACKER_URL/api/connect/meta/callback`.
4. **App settings → Basic**: copy the App ID and App Secret into `META_APP_ID` and `META_APP_SECRET`. Set `META_ENABLED=true`.
5. The person who clicks **Connect** needs a role on the ad account in Business Manager.

Token lifetime: Meta issues a long-lived user token (about 60 days) and no refresh token. Reconnect before it expires, or later switch to a **System User** token from Business Manager, which does not expire.

**Tagging:** add URL parameters `utm_source=meta&utm_medium=paid_social&utm_campaign={{campaign.id}}&utm_content={{ad.id}}`. The tracker reads each creative's `url_tags` and links at every sync, so other tags match automatically too; ads with no tags cannot be matched. Conversions count `lead` and `offsite_conversion.fb_pixel_lead` actions.

---

## 5. Microsoft Advertising: Azure app and developer token

Read-only: campaigns, ad groups, ads (status and the utm tags in their final URLs and URL suffixes) and a daily
ad performance report (spend, impressions, clicks, qualified conversions). TUEGO's account is ELCHAI WORLD FZCO
(account ID 188534156).

1. **Developer token:** https://developers.ads.microsoft.com/Account, signed in as a Super Admin of the account.
2. **Azure app:** portal.azure.com → Microsoft Entra ID → App registrations. Supported account types: any
   organisational directory and personal Microsoft accounts. Redirect URI (Web):
   `{APP_URL}/api/connect/microsoft_ads/callback`. Create a client secret.
3. **Server settings:** `MICROSOFT_ADS_CLIENT_ID`, `MICROSOFT_ADS_CLIENT_SECRET`, `MICROSOFT_ADS_DEVELOPER_TOKEN`,
   `MICROSOFT_ADS_ENABLED=true`, and optionally `MICROSOFT_ADS_AD_ACCOUNT_ID=188534156` to pick the account.
4. **Connect:** Settings → Microsoft Advertising → Connect, sign in, and choose the account. The customer ID is
   looked up from the signed-in user; it does not need to be set.

The sign-in scope is `https://ads.microsoft.com/msads.manage offline_access`. Access tokens last about an hour and
are refreshed at each sync. Reports are built on Microsoft's side; a sync waits up to three minutes for one.

## 6. TikTok: app in TikTok API for Business

Read-only: campaigns and ads (status and the utm tags in their landing-page URLs) and a daily ad report (spend,
impressions, clicks, conversions, video plays). TUEGO's advertiser is Elchai_kndp9n (7714243006689394740).

1. **App:** https://business-api.tiktok.com/portal → My Apps → Create, as an admin of the advertiser. Permissions:
   ad account management, ads management (read) and reporting only. Advertiser redirect URL:
   `{APP_URL}/api/connect/tiktok/callback`. TikTok reviews new apps before they work.
2. **Server settings:** `TIKTOK_APP_ID`, `TIKTOK_APP_SECRET`, `TIKTOK_ENABLED=true`, and optionally
   `TIKTOK_AD_ACCOUNT_ID=7714243006689394740` to pick the advertiser.
3. **Connect:** Settings → TikTok → Connect, authorise the advertiser in TikTok, and choose it.

TikTok's access token does not expire; it lasts until the advertiser removes the app's access, after which Connect
has to be done again. Daily reports are read in 30-day windows.

## 7. TUEGO Sales (NFC only): numbers key

NFC's Sales tab is filled from TUEGO, not from an ad platform: every sync pulls the NFC organisation's Sales numbers
(counts per outreach per day, no personal data) from TUEGO's numbers endpoint. Contract: docs/ingest-contract.md,
"NFC Sales lines".

1. **In TUEGO:** set a numbers key for the NFC organisation.
2. **Server settings** (secret store only, e.g. `deploy/set-secret.sh NAME` on the server or a Vercel environment
   variable marked Sensitive): `NFC_TUEGO_SALES_NUMBERS_URL` = `{TUEGO product origin}/api/sales/numbers` and
   `NFC_TUEGO_SALES_NUMBERS_KEY` = the key. The key is sent as `X-Numbers-Key` and never logged.
3. **Check:** switch to NFC, **Sync all now**; **Settings → Recent sync jobs** shows a `sales_sync` / `tuego_sales` run.
   `succeeded` with its rows; `failed` with the reason (401 wrong key, 404 no key set in TUEGO, 422 bad range);
   `skipped` while either setting is unset.

## Personal data

- Scopes are read-only. The tracker does not create audiences, upload conversions or send any enquiry field to LinkedIn, Google or Meta.
- Click IDs (`li_fat_id`, `gclid`, `fbclid`, `msclkid`) are stored with the enquiry only as the site sends them (the site keeps `li_fat_id` only with marketing consent). They are not sent anywhere.
- OAuth tokens are encrypted at rest with AES-256-GCM (`TOKEN_ENCRYPTION_KEY`).

---

## Verifying live access (one successful read per source)

Connected is not the same as verified. For each source, after connecting:

1. In **Settings → Data sources**, press **Sync now** on the card.
2. The card's **Last sync** must say `succeeded` with a row count above zero, and **Settings → Recent sync jobs** shows the same run with its date range.
3. On the Overview, the source's card shows figures that match the platform's own UI for the same dates (allow for time zone: the tracker uses UTC).

Until all three show a succeeded run with rows, treat the dashboard as not yet reading live data. Sample data is labelled on every page where it appears.
