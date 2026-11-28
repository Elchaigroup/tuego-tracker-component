ALTER TABLE "ad_insights_daily" ADD COLUMN "outbound_clicks" integer;--> statement-breakpoint
ALTER TABLE "ad_insights_daily" ADD COLUMN "landing_page_views" integer;--> statement-breakpoint
ALTER TABLE "enquiries" ADD COLUMN "walkthrough_held" boolean DEFAULT false NOT NULL;