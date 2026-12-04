# Recruiting

Recruitment advertising is tracked apart from the TUEGO and Center AI Vision campaigns. Pick
**Recruiting** in the brand switcher.

```
 Recruitment ad ──► Careers page (elchaigroup.com) ──► TUEGO HR Work Floor (application saved)
       │                                                        │ counts only
       └── spend, clicks (sync every 30 min) ──► Tracker ◄──────┘  GET /careers/v1/report
```

## What is shared and what is not

| Reused | Not used by Recruiting |
| --- | --- |
| Ad platform sync, GA4 sync, campaign and creative tags, tag matching, test exclusion | Enquiry forms, site keys, qualification statuses, replies, team API, the analyst, the benchmark |

Recruiting data lives in its own Postgres schema (`recruiting`) with its own ad connections, so a
commercial audience, pixel or budget is never read or changed from here. The tracker creates no
page, ad account or campaign and publishes nothing.

## The figures

TUEGO answers `GET {RECRUITING_REPORT_URL}?from=YYYY-MM-DD&to=YYYY-MM-DD` (bearer
`RECRUITING_REPORT_TOKEN`) with counts by role and campaign tags:

```json
{ "from": "2026-12-01", "to": "2026-12-31", "timeZone": "Asia/Dubai",
  "openings": [{ "id": "…", "slug": "b2b-sales-partner", "title": "B2B Sales Partner", "open": true }],
  "rows": [{ "openingId": "…", "utmSource": "meta", "utmMedium": "paid_social",
             "utmCampaign": "recruit_b2b-sales-partner", "utmContent": "ad1",
             "applications": 3, "shortlisted": 1, "interviewsHeld": 0 }] }
```

- **Saved applications:** unique applications saved in TUEGO. Someone who had already applied for the role is not counted again.
- **Shortlisted:** past HR's screening. **Interviews held:** an interview that took place.
- **Cost per qualified application** = spend ÷ shortlisted. **Cost per interview held** = spend ÷ interviews held. With none, the page says **Not calculable**.
- **Platform conversions** are what Meta, Google or LinkedIn report. They sit in their own tile and are never added to applications.
- The table has one row per role. The figures by campaign and creative are still computed (`buildRecruitingReport`) but not shown; Campaign matching in Settings is hidden for Recruiting.
- **Unattributed:** applications whose link matched none of the role's campaigns, or whose applicant declined analytics (TUEGO then keeps no tags).
- Test submissions are left out by TUEGO. CVs, answers, contact details, transcripts and scores never leave it.

## Links by role and creative

A campaign belongs to the role whose tag its link carries: `utm_campaign=recruit_<role slug>`,
with `utm_content` naming the creative. The page lists the link for every open role and synced ad
once `RECRUITING_CAREERS_URL` is set. A campaign with no role tag is listed separately and its
spend is counted for no role.

## Setting it up

1. Set `RECRUITING_REPORT_URL`, `RECRUITING_REPORT_TOKEN` (TUEGO's `ELCHAI_CAREERS_REPORT_TOKEN`) and `RECRUITING_CAREERS_URL`.
2. Deploy and run the migrations: the script creates the `recruiting` schema.
3. With Recruiting selected, connect the recruitment ad accounts in Settings (pin them with `RECRUITING_META_AD_ACCOUNT_ID` and the like).

To switch it off, remove the `recruiting` entry from `apps/web/src/lib/brands.ts`; the schema can stay.
