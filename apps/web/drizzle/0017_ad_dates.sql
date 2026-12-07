ALTER TABLE "ad_campaigns" ADD COLUMN "started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "ad_campaigns" ADD COLUMN "first_seen_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "ad_creatives" ADD COLUMN "started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "ad_creatives" ADD COLUMN "first_seen_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
-- Existing rows: first seen = their earliest day of delivery, else their last sync time (not the migration time).
UPDATE "ad_campaigns" c SET "first_seen_at" = least(c."updated_at", coalesce((SELECT min(i."date")::timestamptz FROM "ad_insights_daily" i WHERE i."platform" = c."platform" AND i."campaign_id" = c."id"), c."updated_at"));--> statement-breakpoint
UPDATE "ad_creatives" a SET "first_seen_at" = least(a."updated_at", coalesce((SELECT min(i."date")::timestamptz FROM "ad_insights_daily" i WHERE i."platform" = a."platform" AND i."creative_id" = a."id"), a."updated_at"));
