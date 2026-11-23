import { parseArgs } from "node:util";
import { eq, inArray } from "drizzle-orm";
import { CITIES, COMPANY_SIZES, WORKFLOWS, isoDate, type QualificationStatus } from "@tuego/core";
import { getDb } from "../src/db/client";
import { adCampaigns, adCreatives, adInsightsDaily, auditLog, contacts, enquiries, sites, siteTrafficDaily } from "../src/db/schema";
import { ingestEnquiry } from "../src/server/ingest";

// SAMPLE DATA. Synthetic enquiries, campaigns and spend for local development and demos.
// Every row is flagged is_sample and the people are fictional (Sample Person NN, example.com).
//   pnpm db:seed            add sample data (replaces earlier sample data)
//   pnpm db:seed --clear    remove all sample data

const { values } = parseArgs({ options: { clear: { type: "boolean", default: false }, days: { type: "string", default: "30" } } });
const db = getDb();

const SAMPLE_SITE = { slug: "sample.local", name: "Sample site (local development)", siteKey: "tsk_sample_local_dev", allowedOrigins: ["http://localhost:3000", "http://localhost:3210"] };

async function clear() {
  const sampleEnquiries = await db.select({ id: enquiries.id }).from(enquiries).where(eq(enquiries.isSample, true));
  if (sampleEnquiries.length) {
    await db.delete(auditLog).where(inArray(auditLog.entityId, sampleEnquiries.map((e) => e.id)));
  }
  await db.delete(enquiries).where(eq(enquiries.isSample, true));
  await db.delete(contacts).where(eq(contacts.isSample, true));
  await db.delete(adInsightsDaily).where(eq(adInsightsDaily.isSample, true));
  await db.delete(siteTrafficDaily).where(eq(siteTrafficDaily.isSample, true));
  await db.delete(adCreatives).where(eq(adCreatives.isSample, true));
  await db.delete(adCampaigns).where(eq(adCampaigns.isSample, true));
  const [site] = await db.select().from(sites).where(eq(sites.slug, SAMPLE_SITE.slug));
  if (site) {
    const left = await db.select({ id: enquiries.id }).from(enquiries).where(eq(enquiries.siteId, site.id)).limit(1);
    if (!left.length) await db.delete(sites).where(eq(sites.id, site.id));
  }
}

// Deterministic pseudo-random numbers so the sample data is the same each run.
let seed = 42;
const rand = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = <T,>(list: readonly T[]): T => list[Math.floor(rand() * list.length)]!;

async function main() {
  await clear();
  if (values.clear) {
    console.log("Sample data removed.");
    return;
  }

  const [site] = await db.insert(sites).values(SAMPLE_SITE).onConflictDoUpdate({ target: sites.slug, set: SAMPLE_SITE }).returning();

  const campaigns = [
    { platform: "linkedin" as const, id: "900000001", name: "SAMPLE · TUEGO Launch · Decision makers", utm: "tuego_launch_dm", creatives: [["910000001", "SAMPLE · Video: governed actions"], ["910000002", "SAMPLE · Single image: audit trail"]] },
    { platform: "linkedin" as const, id: "900000002", name: "SAMPLE · TUEGO Launch · HR leaders", utm: "tuego_launch_hr", creatives: [["910000003", "SAMPLE · Carousel: hiring workflow"]] },
    { platform: "google_ads" as const, id: "800000001", name: "SAMPLE · Search · AI governance UAE", utm: "search_ai_governance", creatives: [["810000001", "SAMPLE · RSA: AI governance"], ["810000002", "SAMPLE · RSA: approvals"]] },
  ];

  const days = Number(values.days);
  const today = new Date();
  const dailySpend: Record<string, number> = { "910000001": 55, "910000002": 30, "910000003": 40, "810000001": 18, "810000002": 9 };

  for (const c of campaigns) {
    await db.insert(adCampaigns).values({ platform: c.platform, id: c.id, name: c.name, status: "ACTIVE", utmCampaign: c.utm, isSample: true });
    for (const [id, name] of c.creatives) {
      await db.insert(adCreatives).values({ platform: c.platform, id: id!, campaignId: c.id, name, isSample: true });
      const rows = [];
      for (let d = 1; d <= days; d++) {
        const date = isoDate(new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - d)));
        const spend = Math.round(dailySpend[id!]! * (0.7 + rand() * 0.6) * 100) / 100;
        const impressions = Math.round(spend * (c.platform === "linkedin" ? 45 : 30) * (0.8 + rand() * 0.4));
        const clicks = Math.round(impressions * (c.platform === "linkedin" ? 0.009 : 0.04) * (0.6 + rand() * 0.8));
        const videoViews = name!.includes("Video") ? Math.round(impressions * (0.2 + rand() * 0.1)) : 0;
        rows.push({ platform: c.platform, date, campaignId: c.id, creativeId: id!, spend, currency: "USD", impressions, clicks, videoViews, conversions: rand() < 0.15 ? 1 : 0, isSample: true });
      }
      await db.insert(adInsightsDaily).values(rows);
    }
  }

  // Sample GA4 traffic: paid campaigns plus organic and direct.
  const trafficSources: [string, string, string, string, number][] = [
    ["tuego_launch_dm", "linkedin", "paid_social", "910000001", 22], ["tuego_launch_dm", "linkedin", "paid_social", "910000002", 12],
    ["tuego_launch_hr", "linkedin", "paid_social", "910000003", 14], ["search_ai_governance", "google", "cpc", "810000001", 18],
    ["search_ai_governance", "google", "cpc", "810000002", 7], ["", "google", "organic", "", 25], ["", "", "", "", 15],
  ];
  const trafficRows = [];
  for (let d = 1; d <= days; d++) {
    const date = isoDate(new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - d)));
    for (const [utmCampaign, utmSource, utmMedium, utmContent, base] of trafficSources) {
      const sessions = Math.round(base * (0.6 + rand() * 0.8));
      const engagedSessions = Math.round(sessions * (0.45 + rand() * 0.25));
      trafficRows.push({ propertyId: "sample", date, utmCampaign, utmSource, utmMedium, utmContent, sessions, engagedSessions, totalUsers: Math.round(sessions * 0.9), keyEvents: rand() < 0.2 ? 1 : 0, isSample: true });
    }
  }
  await db.insert(siteTrafficDaily).values(trafficRows);

  // Sample enquiries: ~45 contacts, some submitting twice, one honeypot bot, some organic.
  const utmChoices: [string | null, string | null][] = [
    ["tuego_launch_dm", "910000001"], ["tuego_launch_dm", "910000002"], ["tuego_launch_hr", "910000003"],
    ["search_ai_governance", "810000001"], ["search_ai_governance", "810000002"], [null, null],
  ];
  const statuses: QualificationStatus[] = ["new", "qualified", "qualified", "not_qualified", "new"];
  const reviewersPool = ["sample.reviewer@elchaigroup.com"];
  let made = 0;
  for (let i = 1; i <= 45; i++) {
    const n = String(i).padStart(2, "0");
    const [campaign, content] = pick(utmChoices);
    const submissions = rand() < 0.15 ? 2 : 1;
    for (let s = 0; s < submissions; s++) {
      const daysAgo = Math.floor(rand() * days);
      const submittedAt = new Date(today.getTime() - daysAgo * 86400_000 - Math.floor(rand() * 36e6)).toISOString();
      const submissionId = crypto.randomUUID();
      await ingestEnquiry(
        db,
        site!,
        {
          submission_id: submissionId,
          submitted_at: submittedAt,
          site: "sample.local",
          form: "walkthrough",
          fields: {
            full_name: `Sample Person ${n}`,
            work_email: s === 1 ? `Sample${n}+again@example.com` : `sample${n}@example.com`,
            company: `Sample Co ${n}`,
            role: pick(["COO", "Head of HR", "CTO", "Risk Manager", "Operations Lead", "Analyst"]),
            city: pick(CITIES),
            company_size: pick(COMPANY_SIZES),
            workflow: pick(WORKFLOWS),
            improve: "Sample data: synthetic enquiry text.",
            phone: null,
          },
          attribution: {
            utm_source: campaign ? (campaign.startsWith("search") ? "google" : "linkedin") : null,
            utm_medium: campaign ? (campaign.startsWith("search") ? "cpc" : "paid_social") : null,
            utm_campaign: campaign,
            utm_content: content,
            utm_term: null,
            li_fat_id: null,
            gclid: null,
            fbclid: null,
            referrer: null,
            landing_url: "https://tuego.ai/walkthrough",
          },
          consent: { analytics: rand() < 0.8, marketing: rand() < 0.6 },
          honeypot: null,
        },
        { ip: "sample", userAgent: "seed-script" },
      );
      const status = s === 0 ? pick(statuses) : "new";
      await db
        .update(enquiries)
        .set({
          isSample: true,
          status,
          reviewer: status === "new" ? null : pick(reviewersPool),
          reason: status === "qualified" ? "Sample: decision maker, fits the workflow." : status === "not_qualified" ? "Sample: outside the target size." : null,
          decisionRole: status === "qualified" ? "decision_maker" : "unknown",
          workflowFit: status === "qualified" ? "fits" : status === "not_qualified" ? "no_fit" : "unknown",
          reviewedAt: status === "new" ? null : new Date().toISOString(),
        })
        .where(eq(enquiries.submissionId, submissionId));
      made++;
    }
  }
  // One bot submission caught by the honeypot.
  const botId = crypto.randomUUID();
  await ingestEnquiry(
    db,
    site!,
    {
      submission_id: botId, submitted_at: new Date().toISOString(), site: "sample.local", form: "walkthrough",
      fields: { full_name: "Sample Bot", work_email: "bot@example.com", company: "Sample Spam", role: "Bot", city: "other", company_size: "1-50", workflow: "other", improve: null, phone: null },
      attribution: {}, consent: { analytics: false, marketing: false }, honeypot: "http://spam.example",
    },
    { ip: "sample", userAgent: "seed-script" },
  );
  await db.update(enquiries).set({ isSample: true }).where(eq(enquiries.submissionId, botId));
  made++;
  await db.update(contacts).set({ isSample: true }).where(inArray(contacts.id, db.select({ id: enquiries.contactId }).from(enquiries).where(eq(enquiries.isSample, true))));

  console.log(`Sample data added: ${campaigns.length} campaigns, ${made} enquiries over ${days} days.`);
  console.log(`Sample site key for local testing: ${SAMPLE_SITE.siteKey} (origins ${SAMPLE_SITE.allowedOrigins.join(", ")})`);
}

await main();
process.exit(0);
