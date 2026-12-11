# How the TUEGO Tracker works, A to Z

The tracker records every enquiry from the TUEGO and Center AI Vision websites. The team qualifies each one, and the tracker emails a reply through the mail team. It also pulls in what each ad cost and shows **which ads bring qualified enquiries and at what price**.

Live at https://tuego-tracker.200-141-4-102.sslip.io. Code: github.com/Elchaigroup/tuego-tracker-component.

```
 Website form ──► 1. Ingest ──► 2. Enquiry stored ──► 3. Team reviews ──► 4. Reply emailed
                                        │                                  (team API)
 Ad platforms ──► 5. Sync every 30 min ─┤
 GA4 ───────────► 6. Site traffic ──────┤
                                        ▼
                         7. Matching (utm tags) ──► 8. Reports, exports, AI analyst
```

---

## A. Two brands, one tracker

| Brand | Website and form | Data kept in |
| --- | --- | --- |
| **TUEGO** | tuego.ai: "Book a walkthrough" | database schema `public` |
| **Center AI Vision (CAV)** | console.centeraivision.com: "Request GPU capacity" | database schema `cav` |

A switch at the top of the app picks the brand. The brands never mix: each website has its own **site key**, and that key decides which brand's database the enquiry goes to.

---

## 1. Ingest: a visitor sends the form

1. The visitor fills in the form.
   - **TUEGO walkthrough:** name, work email, company, role, city, company size, topic, and an optional message and phone.
   - **CAV capacity request:** GPU type, number of GPUs, how long, start date, and notes.
2. The website sends it to `POST /api/ingest/enquiries` with its site key ([contract](ingest-contract.md)), along with:
   - a **submission ID**, made once per submission
   - the visit's **campaign tags** (`utm_source`, `utm_campaign`, `utm_content`, …), plus click IDs (`gclid`, `fbclid`, `li_fat_id`), the referrer and the landing page
   - the visitor's **consent** (analytics and marketing)
   - a hidden **honeypot** field, which only bots fill in
3. The tracker checks the request:
   - **Site key and origin:** browsers may post only from that site's own web addresses. Preview websites are allowed, but their submissions are marked as tests.
   - **Rate limit:** too many submissions from one IP address are refused. The IP address is stored only as a hash.
   - **Spam:** a filled honeypot marks the enquiry as spam.
   - **Test:** test email domains, "QA test" as the name, or a preview website mark it as a test.
4. **One submission is one enquiry.** If the same submission ID arrives twice (a retry, a double click, a lost response), the tracker returns the first result and creates nothing new.
   - CAV's console keeps each capacity request and retries sending it every minute until the tracker confirms it. So no request is lost when the tracker is down, and none is counted twice.

## 2. The enquiry and the contact

- Each submission becomes an **enquiry**. Each person, matched on their normalised work email, is one **contact**.
- A person who enquires twice is one contact with two enquiries. Reports count **unique contacts**, so repeats don't inflate results.
- Spam and test enquiries are kept but never change a real contact's details. They are left out of every count, report and the team API.

## 3. Review: the team qualifies each enquiry

- Reviewers sign in with an allowlisted @elchaigroup.com Google account.
- **Enquiries** lists everything with filters. Opening an enquiry shows its details, its campaign and its history.
- A reviewer sets the qualification:
  - **New:** not looked at yet
  - **Qualified:** a real lead we want
  - **Not qualified**
- A reviewer can also mark an internal request as a test, or undo that. Every change is recorded in the audit log: who, what and when.

## 4. Reply: the mail team's system emails the client

The setup is in Settings → Replies ([team API guide](team-api.md)):

1. Marketing writes one reply per topic, plus a **fallback** reply. Placeholders such as `{first_name}`, `{company}` and `{request}` are filled in for each enquiry. Each brand also has one **email signature** (HTML and plain text).
2. An admin creates an **API key** for the mail team. Each key belongs to one brand.
3. The mail team's system then repeats this every few minutes:
   - `GET /api/v1/enquiries` returns the enquiries not yet replied to, each with its reply already filled in.
   - It emails the client.
   - `POST /api/v1/enquiries/{id}/replied` marks the enquiry replied, and it leaves the list.

The tracker never emails anyone itself. Spam, tests and sample data never appear in the API.

## 5. Ad data: synced every 30 minutes

The server runs `/api/cron/sync` every 30 minutes. For each brand and each connected platform it fetches:

| Platform | What it brings |
| --- | --- |
| **Meta** (Facebook, Instagram) | campaigns, ads, daily spend, impressions, clicks, landing-page views, video views, conversions, website registrations |
| **Google Ads** | campaigns, ads, daily spend, impressions, clicks, conversions |
| **LinkedIn** | campaigns, ads, daily spend, impressions, clicks, conversions |

- Platforms are connected in **Settings** by signing in to the ad account (OAuth). The tokens are stored encrypted and refreshed automatically ([how to connect](connect-platforms.md)).
- **Each ad's status** comes from the platform (running, paused, removed). An ad the platform no longer returns is marked *removed*. The Ads page splits ads into **Running** and **Paused or ended**.
- **Tag history:** every sync stores the `utm_campaign` and `utm_content` each ad has carried. An ad that is republished with new tags still keeps its earlier enquiries.
- **CAV only:** the console reports daily sign-ups by campaign tags, sales requests and paid top-ups. The tracker reads this report through a server-only token.
- Each sync is a **job**, shown with its status and any error. A manual sync: `pnpm --filter @tuego/web sync --brand cav --days 30`.

## 6. Site traffic (GA4)

A read-only Google service account fetches **daily GA4 sessions** by source, medium, campaign and content. These show how many visits each campaign and creative brought, alongside the enquiries.

## 7. Matching: which ad brought which enquiry

Each enquiry carries the campaign tags of the visit it came from. The tracker links it to a campaign and an ad in this order:

1. The **utm tag set by hand** for the campaign or ad in Settings
2. The **tags read from the ad's own link** at each sync, including its earlier tags
3. The campaign or ad **ID**, then its **name**

An enquiry that matches nothing is counted as **unattributed**. It is never guessed.

## 8. Reports

| Page | Shows |
| --- | --- |
| **Dashboard** | the period at a glance: spend, enquiries, qualified contacts, **cost per qualified enquiry** against the **US$200 benchmark** |
| **Ads** | each campaign and ad: spend, impressions, clicks, platform conversions, enquiries, unique and qualified contacts, cost per qualified enquiry; ad previews (video, post), Running or Paused/ended |
| **Insights** | trends and site traffic by campaign and creative |
| **Report** + **PDF / Excel export** | a shareable period report for management |
| **Ask** | ask about any number in plain words; the AI looks it up and explains how it was calculated |

**Cost per qualified enquiry** = campaign spend ÷ unique qualified contacts.

**The AI analyst** (Claude):
- An *Analyst* studies the period and writes recommendations. A *Critic* then checks each one against the same data and keeps, revises or drops it.
- It reads only totals, never names, emails or messages.
- Each report and answer is stored in English and Italian.

## 9. Safety rules built in

- **No personal data leaves for analysis.** The AI tools see totals only. The team API needs a per-brand key.
- **Every change is audited:** qualification, test marks, replies, keys, connections and templates.
- **Tests never count.** QA submissions, preview websites, test email domains and sample rows stay out of all figures and the API.
- **Nothing is counted twice:** one submission is one enquiry, and one person is one contact.

## 10. Where it runs

- One Hostinger VPS (`tuego-vps`, folder `/opt/tuego-tracker`), with Docker Compose running Postgres 17, the app (Next.js), and Caddy for HTTPS.
- Cron runs the sync every 30 minutes.
- To deploy, copy `main` to the server and rebuild:
  ```
  git archive HEAD | ssh tuego-vps 'tar -x -C /opt/tuego-tracker'
  ssh tuego-vps 'cd /opt/tuego-tracker/deploy && docker compose --env-file .env.production up -d --build'
  ```
  Then run the database migrations (`scripts/migrate.ts` in the web container).
- Logs: `docker compose logs web` in `/opt/tuego-tracker/deploy`. Health check: `/api/health`.

---

### One enquiry, start to finish

1. Sara clicks a Meta ad. The ad's link carries `utm_campaign=hr-uae` and `utm_content=walkthrough`.
2. She books a walkthrough on tuego.ai. The site posts it to the tracker with those tags.
3. The tracker stores the enquiry and creates Sara as a contact. It is **New**.
4. Within minutes, the mail team's system picks it up and emails her the HR reply with the signature, then marks it replied.
5. A reviewer opens it and marks it **Qualified**.
6. At the next sync, the tracker has the ad's spend for the day. The Ads page now shows that ad with one more qualified contact and its updated cost per qualified enquiry.
