# Enquiry ingest contract

The marketing site posts each "Book a walkthrough" submission here. This contract is fixed: the site depends on it.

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
    "li_fat_id": "", "gclid": "", "fbclid": "", "referrer": "", "landing_url": ""
  },
  "consent": { "analytics": true, "marketing": false },
  "honeypot": ""
}
```

`null` or empty strings in `attribution`, `improve`, `phone` and `honeypot` are accepted and stored as null. `work_email` is stored as typed (trimmed) and normalised separately for contact matching. Unknown extra keys are ignored.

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
