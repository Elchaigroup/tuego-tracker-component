CREATE TABLE "site_traffic_daily" (
	"source" text DEFAULT 'ga4' NOT NULL,
	"property_id" text NOT NULL,
	"date" date NOT NULL,
	"utm_campaign" text DEFAULT '' NOT NULL,
	"utm_source" text DEFAULT '' NOT NULL,
	"utm_medium" text DEFAULT '' NOT NULL,
	"utm_content" text DEFAULT '' NOT NULL,
	"sessions" integer DEFAULT 0 NOT NULL,
	"engaged_sessions" integer DEFAULT 0 NOT NULL,
	"total_users" integer DEFAULT 0 NOT NULL,
	"key_events" numeric(14, 2) DEFAULT 0 NOT NULL,
	"job_id" uuid,
	"is_sample" boolean DEFAULT false NOT NULL,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "site_traffic_daily_property_id_date_utm_campaign_utm_source_utm_medium_utm_content_pk" PRIMARY KEY("property_id","date","utm_campaign","utm_source","utm_medium","utm_content")
);
--> statement-breakpoint
ALTER TABLE "ad_insights_daily" ADD COLUMN "video_views" integer DEFAULT 0 NOT NULL;