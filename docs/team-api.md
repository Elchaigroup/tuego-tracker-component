# Team API: new enquiries and the reply to send

For the mail team's developer. Your system reads new enquiries from the tracker, emails each client the reply that
comes with the enquiry, then tells the tracker it has done so.

## Connection

| | |
| --- | --- |
| Base address | `https://tuego-tracker.200-141-4-102.sslip.io/api/v1` |
| Sign-in | Header `Authorization: Bearer <API key>` on every request |
| Format | JSON, UTF-8. Times are ISO 8601 in UTC. |
| Limit | 120 requests a minute per key (HTTP 429 with `Retry-After` above that) |

The key is created in the tracker under Settings → Replies and sent to you privately. Each key belongs to one brand
(TUEGO or Center AI Vision); a second brand needs its own key. Keep the key on your server, never in a browser or app.
The responses contain clients' names, emails and phone numbers.

## The loop

Every few minutes (5 is plenty):

1. `GET /enquiries`: the enquiries not yet replied to, oldest first.
2. For each one, send `reply.subject` and `reply.body` to `reply.to`. If `reply` is `null`, no reply is written for
   that topic yet: skip it and it stays in the list until one is.
3. `POST /enquiries/{id}/replied` once the email has gone. It then leaves the list.

If step 3 fails, the enquiry comes back on the next read, so record the ids you have emailed on your side too and do
not email a client twice.

## GET /enquiries

Query parameters, all optional:

| Name | Values | Default |
| --- | --- | --- |
| `status` | `unreplied`, `replied` or `all` | `unreplied` |
| `since` | ISO time; only enquiries received at or after it | none |
| `limit` | 1 to 100 | 50 |

```bash
curl -s https://tuego-tracker.200-141-4-102.sslip.io/api/v1/enquiries \
  -H "Authorization: Bearer $TRACKER_API_KEY"
```

```json
{
  "data": [
    {
      "id": "0b7c1d8e-1111-4222-8333-444455556666",
      "brand": "tuego",
      "received_at": "2026-11-28T10:00:00.000Z",
      "client": {
        "full_name": "Sara Khan",
        "first_name": "Sara",
        "email": "sara@acme.example",
        "company": "Acme Trading",
        "role": "HR Director",
        "phone": "+971 50 000 0000",
        "city": "Dubai",
        "company_size": "51-200"
      },
      "enquiry": {
        "topic": "hr_hiring",
        "topic_label": "HR & hiring",
        "message": "Screening candidates takes too long",
        "form": "walkthrough",
        "page": "https://www.tuego.ai/",
        "utm_campaign": "hr-uae"
      },
      "consent_marketing": false,
      "qualification": "new",
      "reply": {
        "to": "sara@acme.example",
        "subject": "Your TUEGO walkthrough, Sara",
        "body": "Hi Sara,\n\nThank you for asking about TUEGO for HR & hiring at Acme Trading…",
        "template": "hr_hiring"
      },
      "replied_at": null,
      "replied_by": null
    }
  ],
  "has_more": false
}
```

- `reply.body` is plain text with `\n` line breaks. Send it as text, or turn line breaks into `<br>` for HTML.
- When a brand has an email signature saved under Settings → Replies, `reply.body` includes its plain-text
  signature and `reply.html` contains the complete formatted reply with its HTML signature. Send these as
  `multipart/alternative` (plain text first, HTML second). Do not append the signature again. `reply.html` is
  omitted when no signature is set. Enquiry text is escaped in the HTML version; signature HTML is authored by
  an administrator. Signature changes apply to future reads and never resend past replies.
- `phone`, `message`, `page` and `utm_campaign` can be `null`.
- `topic` is one of `hr_hiring`, `technology_ai`, `operations`, `risk_governance`, `other` for TUEGO walkthroughs,
  and `gpu_capacity` for Center AI Vision's GPU capacity requests (which use the fallback reply).
- For a GPU capacity request, `enquiry.request` is one line such as `"100 × H200 · 1–3 months · from 2027-01"`,
  `enquiry.details` holds `org_type`, `gpu`, `gpu_count`, `duration`, `start` and `notes`, `enquiry.message` is the
  notes, and `client.role`, `client.city` and `client.company_size` can be `null`. Both are `null` for walkthroughs.
  Replies can use the `{request}` placeholder.
- `consent_marketing` says whether the client agreed to marketing email. Replying to their enquiry is fine either
  way; add them to newsletters only when it is `true`.
- `has_more: true` means there are more than `limit`; read again after marking these as replied, or use a larger
  `limit`.
- Spam, test submissions and sample data are never returned.

## GET /enquiries/{id}

One enquiry, same shape, as `{ "data": { … } }`. 404 if the id is unknown.

## POST /enquiries/{id}/replied

Body optional:

```json
{ "by": "mail-system", "sent_at": "2026-11-28T10:05:00Z" }
```

`by` (who or what sent it, shown in the tracker) defaults to the key's name; `sent_at` defaults to now.

```bash
curl -s -X POST https://tuego-tracker.200-141-4-102.sslip.io/api/v1/enquiries/0b7c1d8e-1111-4222-8333-444455556666/replied \
  -H "Authorization: Bearer $TRACKER_API_KEY" -H "Content-Type: application/json" \
  -d '{"by":"mail-system"}'
```

Returns the enquiry with `replied_at` set. Calling it again changes nothing (the first time is kept).

## GET /figures/enquiries

For a report that counts enquiries beside ad spend, such as Marketing's tracker in Tuego. Each enquiry comes as its
day, its ad tags and how it went. No name, email, phone number, company or message is in the answer.

| Name | Values | |
| --- | --- | --- |
| `from`, `to` | Days as `YYYY-MM-DD`, both included | Required, at most 92 days a request |

```json
{
  "brand": "tuego",
  "enquiries": [
    {
      "id": "0b7c1d8e-1111-4222-8333-444455556666",
      "day": "2026-12-03",
      "contact": "5f0e2c1a-1111-4222-8333-444455556666",
      "utm_source": "linkedin",
      "utm_medium": "paid_social",
      "utm_campaign": "hr-uae",
      "utm_content": "video_a",
      "qualified": true,
      "walkthrough_held": false
    }
  ]
}
```

- `day` is the day in Dubai, as Paid ads counts it. A tag the link did not carry is `null`.
- `contact` is a random code: two enquiries with the same code came from one person.
- The key is the same kind as for the enquiries above, so it can also read those, with their names and emails. Give
  the report a key of its own, so that it can be revoked alone.
- Spam, test submissions and sample data are never returned.

## Errors

| HTTP | `error` | Meaning |
| --- | --- | --- |
| 400 | `invalid_query`, `invalid_body`, `invalid_json` | A parameter or the body is wrong; `message` says which |
| 401 | `unauthorized` | Missing, wrong or revoked key |
| 404 | `not_found` | No such enquiry (or not this key's brand) |
| 429 | `rate_limited` | Too many requests; wait `Retry-After` seconds |
| 500 | | Tracker error; try again later |

## Changing the replies

The subject and message for each topic are written in the tracker (Settings → Replies) by the marketing team, with
placeholders such as `{first_name}` and `{company}` that the tracker fills per enquiry. Your system does not need to
change when the wording changes.
