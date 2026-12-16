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

## NFC dealer application and buyer request

NFC's website sends its forms to NFC's own forms service, which passes each real (non-spam) form on to this endpoint,
server to server, with NFC's site key and no `Origin` header. Same envelope as above; `form` is `pilot_application`
or `buyer_request`, `site` is `nfcars.ai`, and `attribution` holds the ad tags the visitor arrived with.

- `pilot_application` fields: `work_email` and `company` (the dealership) required; `full_name`, `phone`,
  `licence_emirate`, `cars_in_stock`, `test_car` optional.
- `buyer_request` fields: `work_email` (the buyer's email) and `make_and_model` required; `full_name`, `company`,
  `phone`, `model_year_from`, `model_year_to`, `maximum_mileage_km`, `spec_region`, `budget_amount`, `budget_currency`,
  `delivery_country` optional.

A missing name or company is stored as an empty string. The request shows on the enquiry list and page as one line.

## Responses

| Status | Body | Meaning |
|---|---|---|
| 201 | `{ submission_id, contact_id, duplicate, test }` | New enquiry stored. |
| 200 | same body as the first response | Replay of a `submission_id` already stored. Nothing new is written. |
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

## NFC Sales lines (TUEGO Sales → tracker; feed not built yet)

NFC's **Sales** tab (NFC brand only) reads table `sales_line_days` in NFC's schema: one row per Sales line per day, counts only. No route takes these rows yet; today they come only from the seed script's sample data (`pnpm db:seed`, every row `is_sample`). The next step is a daily feed from TUEGO Sales (NFC organisation) that writes the day's row for each of the seven lines, replacing an earlier row for the same `date` and `line`. It carries no dealer name, email, phone or words.

| Field | Type | Where TUEGO Sales has it (tuego-clone) |
|---|---|---|
| `date` | `YYYY-MM-DD` | The organisation's own day, in its time zone, as `read_sales_numbers` counts days. |
| `line` | 1–7 | The line's number in its name (`campaign.name`, "NFC 1 · Outbound UAE dealers" … "NFC 7 · Other markets (Saudi first)"). |
| `line_name` | text | `campaign.name`. |
| `leads` | integer | Leads of the line created that day (`lead.created_at`, `lead.campaign_id`): companies a search or list found, and line-2 applications kept. |
| `drafts` | integer | First emails placed as drafts in the mailbox that day (`outreach_placement.placed_at`). |
| `sent` | integer | Of those, first emails a person sent that day (`outreach_placement.sent_at`). |
| `replies` | object | Leads that first replied that day (`outreach_reply.replied_at`), by the sort of the reply (`outreach_email.sorted_as`: `interested`, `question`, `not_now`, `stop`, `out_of_office`, `wrong_person`, `other`, `car_to_assess`, `selling_a_car`, `buyer`), `unsorted` when not sorted yet. |
| `origins` | array | Line of origin: for leads that came with UTMs (line-2 applications, `sales_application.utm_source`, `utm_medium`, `utm_campaign`, `utm_content`), one entry per set of UTMs with its number of `leads`. Empty strings for a missing UTM. |

Not recorded in TUEGO Sales yet, so the page says "Not recorded yet" and the table has no field for them: qualified dealers, walkthroughs booked, business verifications started, and cost per qualified dealer (it needs qualified dealers and a cost per line).
