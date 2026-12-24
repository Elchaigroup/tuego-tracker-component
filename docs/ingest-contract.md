# Enquiry ingest contract

The marketing site posts each "Book a walkthrough" submission here. This contract is fixed: the site depends on it.
Center AI Vision's website posts its GPU capacity requests to the same endpoint with `"form": "gpu_capacity"` and its own site key; see [GPU capacity (Center AI Vision)](#gpu-capacity-center-ai-vision).

```
POST {NEXT_PUBLIC_TRACKER_URL}/api/ingest/enquiries
Content-Type: application/json        (text/plain is also accepted)
X-Site-Key: {NEXT_PUBLIC_TRACKER_SITE_KEY}
```

The site key is public. It identifies the site; the tracker only accepts browser requests from that site's allowed origins (`https://www.tuego.ai` and `https://tuego.ai`).

## Body

```json
{
  "submission_id": "uuid, generated once per form submission",
  "submitted_at": "2026-11-23T08:15:00.000Z",
  "site": "tuego.ai",
  "form": "walkthrough",
  "fields": {
    "full_name": "…",
    "work_email": "…",
    "company": "…",
    "role": "…",
    "city": "dubai | abu_dhabi | other",
    "company_size": "1-50 | 51-200 | 201-500 | 501+",
    "workflow": "hr_hiring | technology_ai | operations | risk_governance | other",
    "improve": "optional",
    "phone": "optional"
  },
  "attribution": {
    "utm_source": "", "utm_medium": "", "utm_campaign": "", "utm_content": "", "utm_term": "",
    "li_fat_id": "", "gclid": "", "fbclid": "", "msclkid": "", "referrer": "", "landing_url": ""
  },
  "consent": { "analytics": true, "marketing": false },
  "honeypot": ""
}
```

`null` or empty strings in `attribution`, `improve`, `phone` and `honeypot` are accepted and stored as null. `work_email` is stored as typed (trimmed) and normalised separately for contact matching. Unknown extra keys are ignored.

## GPU capacity (Center AI Vision)

Center AI Vision's "Request GPU capacity" form uses the same endpoint, headers, envelope (`submission_id`, `submitted_at`, `site`, `attribution`, `consent`, `honeypot`), responses, CORS, rate limits, test and spam rules as the walkthrough. Only `form` and `fields` differ. Its site key belongs to a site in the `cav` brand, so the enquiry is stored with Center AI Vision's data; the walkthrough contract above is unchanged.

```json
{
  "submission_id": "uuid, generated once per form submission",
  "submitted_at": "2026-12-01T08:15:00.000Z",
  "site": "centeraivision.com",
  "form": "gpu_capacity",
  "fields": {
    "full_name": "…, 1–200 characters",
    "work_email": "…, a valid email, up to 320 characters",
    "company": "…, 1–200 characters",
    "org_type": "university | research_lab | company | other",
    "gpu": "e.g. H100, H200, Not sure yet (1–60 characters)",
    "gpu_count": 100,
    "duration": "e.g. 1–3 months (1–60 characters)",
    "start": "YYYY-MM, optional",
    "notes": "optional, up to 5000 characters",
    "phone": "optional, up to 50 characters",
    "role": "optional, up to 200 characters"
  },
  "attribution": { "utm_source": "", "utm_medium": "", "utm_campaign": "", "utm_content": "", "utm_term": "", "gclid": "", "fbclid": "", "msclkid": "", "li_fat_id": "", "referrer": "", "landing_url": "" },
  "consent": { "analytics": true, "marketing": false },
  "honeypot": ""
}
```

- `gpu_count` is a JSON integer from 1 to 100000 (not a string).
- `start` is a month as `YYYY-MM` (e.g. `2027-01`); `null`, an empty string or no key means not given.
- `null` or empty `notes`, `phone` and `role` are stored as null. The walkthrough's `city`, `company_size` and `workflow` are not sent and are stored as null; `org_type`, `gpu`, `gpu_count`, `duration`, `start` and `notes` are stored together as the enquiry's request.
- A missing or invalid field returns 400 `invalid_payload` with paths such as `fields.gpu_count` or `fields.org_type`.

Example:

```bash
curl -i -X POST "$TRACKER_URL/api/ingest/enquiries" \
  -H "Origin: https://centeraivision.com" -H "Content-Type: application/json" -H "X-Site-Key: $CAV_SITE_KEY" \
  --data '{"submission_id":"'"$(uuidgen | tr A-Z a-z)"'","submitted_at":"2026-12-01T08:15:00.000Z","site":"centeraivision.com","form":"gpu_capacity","fields":{"full_name":"Test Person","work_email":"test@example.com","company":"Test Lab","org_type":"research_lab","gpu":"H200","gpu_count":8,"duration":"1–3 months","start":"2027-01","notes":"Fine-tuning"},"attribution":{"utm_campaign":"cav_gpu"},"consent":{"analytics":true,"marketing":false},"honeypot":""}'
```

(`test@example.com` makes this a test record, kept out of reporting.)

## NFC dealer application

NFC's website sends its forms to NFC's own forms service, which passes each real (non-spam) dealer application on to
this endpoint, server to server, with NFC's site key and no `Origin` header. Same envelope as above; `form` is
`pilot_application`, `site` is `nfcars.ai`, and `attribution` holds the ad tags the visitor arrived with.

- `pilot_application` fields: `work_email` and `company` (the dealership) required; `full_name`, `phone`,
  `licence_emirate`, `cars_in_stock`, `test_car` optional.

A missing name or company is stored as an empty string. The application shows on the enquiry list and page as one line.

**No full buyer request.** Every NFC buyer request, with or without the buyer's marketing (newsletter) consent, is sent
only as the minimum record below. A full buyer request (`form: "buyer_request"`, with the buyer's name, email, phone,
car or any other text) is refused with 400 `invalid_payload` (issue path `form`): nothing is stored, no contact or
enquiry is created or changed, and a replay of a `submission_id` already stored is refused the same way, leaving the
stored row as it was. Buyer requests stored as full enquiries before this rule stay as they are: listed, shown,
reported and exported as before.

## NFC buyer-request record (`buyer_request_count`)

NFC's forms service sends one minimum record per buyer request, server to server, with NFC's site key and no `Origin`
header. It carries no name, email, phone, company, car, budget or other text the buyer wrote, and no consent. It is
stored apart from enquiries (`reporting_records`): it never appears in the enquiry list, never creates or changes a
contact, never counts as a repeat contact, is never returned by the team API (`/api/v1`) and is never replied to.
Reports count it as an enquiry with the contact withheld.

The body is **strict**: exactly these keys, at every level. Any other key (`fields`, `work_email`, `full_name`,
`phone`, `consent`, `honeypot`, `make_and_model`, `message`, `utm_term`, `gclid`, …) is refused with 400 and nothing
is stored.

```jsonc
{
  "submission_id": "uuid: the platform's id of the buyer request, the same on every try",
  "submitted_at": "ISO 8601 date-time with Z or an offset",
  "site": "nfcars.ai (1–200 characters)",
  "form": "buyer_request_count",
  "page_language": "en | ar | it",
  "status": "waiting | approved | rejected",
  "attribution": {
    "utm_source": "string or null",
    "utm_medium": "string or null",
    "utm_campaign": "string or null",
    "utm_content": "string or null"
  },
  "is_test": true
}
```

- `attribution` is required; each of its four keys is optional. A value is at most 200 characters of letters, digits,
  `.`, `_` and `-` (the platform's own rule for the tags it keeps). An empty string or `null` is stored as no value.
- `is_test` is required and decided by the platform. The tracker cannot judge it: the record has no email or name. A
  test record is kept and left out of every report. A request from a preview origin is a test record whatever it says.
- Answers: 201 `{ submission_id, status, test }` for a new record; 200 with the same body (the stored values) for a
  record already kept; 409 `{ error: "immutable_field_changed", fields: [...] }` when a delivery for a kept record
  changes anything but `status` (nothing is changed). 400, 401, 403, 413, 429 and 500 as below.
- **Replay rule.** Records are kept once per site and `submission_id`. A later delivery may change `status` alone:
  from `waiting` to `approved` or `rejected`, or between those two. A `waiting` that arrives after a decision is an
  older delivery: 200, nothing changes. `submitted_at` (compared as an instant), `page_language`, the four UTMs and
  `is_test` never change.
- If the same request was stored as a full `buyer_request` enquiry before those were refused (same site and
  `submission_id`), reports count it once, as that stored enquiry.

## Responses

| Status | Body | Meaning |
|---|---|---|
| 201 | `{ submission_id, contact_id, duplicate, test }` | New enquiry stored. |
| 200 | same body as the first response | Replay of a `submission_id` already stored. Nothing new is written. |
| 409 | `{ error: "immutable_field_changed", fields }` | `buyer_request_count` only: a replay changed a field other than `status`. Nothing is changed. |
| 400 | `{ error: "invalid_payload", issues: [{ path, message }] }` or `{ error: "invalid_json" }` | Fix the payload. |
| 401 | `{ error: "missing_site_key" \| "unknown_site_key" }` | Wrong or missing `X-Site-Key`. |
| 403 | `{ error: "origin_not_allowed" }` | Browser origin not on the site's list. |
| 413 | `{ error: "payload_too_large" }` | Body over 32 KB. |
| 429 | `{ error: "rate_limited" }`, `Retry-After` header | Over the limit for this IP and site (default 10 per minute, 60 per hour). |
| 500 | `{ error: "server_error" }` | Retry with the same `submission_id`; it is safe. |

`duplicate` is `true` when the contact already existed: an earlier real enquiry came from the same normalised work email (lower-cased, `+tag` removed, dots ignored for Gmail). The enquiry is still stored and linked to that contact; a contact counts once in reporting.

`test` is `true` when the tracker classed the submission as a test: it came from a preview origin (a `*` pattern in the site's allowed origins), uses a test email domain (`example.com`, `.test`, …) or "QA test" as the name, or a reviewer has since marked it as a test (a replay returns the current flag). Test records stay out of reporting. **The site must not send advertising conversions (Meta Lead, Google Ads conversion) when `test` is `true`.** Until the response arrives, the site cannot know, so it sends advertising conversions only after a successful response.

A filled `honeypot` returns a normal 201, and the enquiry is stored flagged as spam. Spam never updates a real contact's details and is left out of reporting.

## CORS

`OPTIONS` preflights from an allowed origin get `204` with `Access-Control-Allow-Origin: <origin>`, `Access-Control-Allow-Methods: POST, OPTIONS`, `Access-Control-Allow-Headers: Content-Type, X-Site-Key, Accept`, `Access-Control-Max-Age: 86400`. Other origins get `403`. Requests without an `Origin` header (servers, curl) are not subject to CORS but still need the site key and are rate limited.

## Example

```bash
curl -i -X POST "$TRACKER_URL/api/ingest/enquiries" \
  -H "Origin: https://tuego.ai" -H "Content-Type: application/json" -H "X-Site-Key: $SITE_KEY" \
  --data '{"submission_id":"'"$(uuidgen | tr A-Z a-z)"'","submitted_at":"2026-11-23T08:15:00.000Z","site":"tuego.ai","form":"walkthrough","fields":{"full_name":"Test Person","work_email":"test@example.com","company":"Test Co","role":"COO","city":"dubai","company_size":"51-200","workflow":"operations"},"attribution":{"utm_campaign":"tuego_launch"},"consent":{"analytics":true,"marketing":false},"honeypot":""}'
```

## Site guidance

- Generate `submission_id` once per submission and reuse it on retries, so a retry never creates a second enquiry.
- Push the GTM conversion event only after a 200 or 201, with `event_id = submission_id` and no personal fields.

## NFC Sales lines (pulled from TUEGO)

NFC's **Sales** tab (NFC brand only) reads table `sales_line_days` in NFC's schema: one row per TUEGO outreach (Sales line) per day, counts only. The tracker **pulls** these from TUEGO at every sync (the cron sync, **Sync all now** on NFC, and `pnpm --filter @tuego/web sync --brand nfc --platform tuego_sales`), as a `sales_sync` job named `tuego_sales` in the brand's jobs. It carries no dealer name, email, phone or words.

**Settings** (NFC's prefix, `src/lib/brands.ts`; in the deployment's secret store, never in git):

| Setting | Value |
|---|---|
| `NFC_TUEGO_SALES_NUMBERS_URL` | TUEGO's numbers endpoint for the NFC organisation: `{TUEGO product origin}/api/sales/numbers` |
| `NFC_TUEGO_SALES_NUMBERS_KEY` | The numbers key set in TUEGO, sent as `X-Numbers-Key`. Never logged or stored in a job. |

While either is unset the sync is recorded as skipped and the page keeps whatever it has (locally the seed's sample rows, labelled "Sample data").

**Request:** `GET {NFC_TUEGO_SALES_NUMBERS_URL}?from=YYYY-MM-DD&to=YYYY-MM-DD` with header `X-Numbers-Key`. Inclusive range of at most 92 days, in the organisation's own dates. The tracker asks for the last `SYNC_LOOKBACK_DAYS` days (default 7) and today (Dubai dates, as the page counts them), over https only and without following a redirect, so TUEGO's restatements of recent days are pulled again.

**Answer 200:**

```json
{
  "time_zone": "Asia/Dubai",
  "days": [
    {
      "date": "2026-12-15",
      "outreach_id": "…",
      "outreach_name": "NFC 1 · Outbound UAE dealers",
      "leads": 12, "drafts": 10, "sent": 8,
      "replies": { "interested": 1, "car_to_assess": 1 },
      "origins": [{ "utm_source": "meta", "utm_medium": "paid_social", "utm_campaign": "…", "utm_content": "…", "leads": 2 }],
      "qualified": 1, "walkthroughs": 0, "verifications": 0, "credits": 14
    }
  ]
}
```

One entry per outreach per day, zeros included. Every count is a whole number ≥ 0; an answer in another shape fails the sync and writes nothing. **401** (wrong key), **404** (no keys set in TUEGO) and **422** (bad range) are recorded as a failed sync with that reason; rows already stored stay.

**Stored** (`sales_line_days`, key `date` + `outreach_id`): re-pulling a day overwrites its row (upsert), and synced rows have `is_sample = false`.

| Column | From | Meaning |
|---|---|---|
| `date` | `date` | The organisation's own day. |
| `outreach_id` | `outreach_id` | The line's identity. |
| `outreach_name` | `outreach_name` | Shown on the page (the latest day's name). |
| `line_order` | from the name | `n` for a line named "NFC n · …", so lines sort NFC 1 to NFC 7; other names follow, by name. |
| `leads` | `leads` | Leads of the line created that day: companies a search or list found, and line-2 applications kept. |
| `drafts` | `drafts` | First emails placed as drafts in the mailbox that day. |
| `sent` | `sent` | Of those, first emails a person sent that day. |
| `replies` | `replies` | Leads that first replied that day, by the reply's sort (`interested`, `question`, `not_now`, `stop`, `out_of_office`, `wrong_person`, `other`, `car_to_assess`, `selling_a_car`, `buyer`; `unsorted` when not sorted yet). A sort the page does not know counts under Other. |
| `origins` | `origins` | Line of origin: one entry per set of UTMs (`utm_source`, `utm_medium`, `utm_campaign`, `utm_content`; empty string when missing) with its number of `leads`. |
| `qualified` | `qualified` | Dealers qualified against NFC's criteria. |
| `walkthroughs` | `walkthroughs` | Walkthroughs held. |
| `verifications` | `verifications` | Business verifications started. |
| `credits` | `credits` | Apollo credits the line spent. The page shows credits ÷ qualified as Apollo credits per qualified dealer ("—" with no qualified dealer). |
