CREATE TABLE "reporting_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"site_id" uuid NOT NULL,
	"submission_id" uuid NOT NULL,
	"form" text NOT NULL,
	"submitted_at" timestamp with time zone NOT NULL,
	"page_language" text NOT NULL,
	"status" text NOT NULL,
	"utm_source" text,
	"utm_medium" text,
	"utm_campaign" text,
	"utm_content" text,
	"is_test" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reporting_records_site_submission_key" UNIQUE("site_id","submission_id"),
	CONSTRAINT "reporting_records_form_valid" CHECK ("reporting_records"."form" = 'buyer_request_count'),
	CONSTRAINT "reporting_records_page_language_valid" CHECK ("reporting_records"."page_language" in ('en', 'ar', 'it')),
	CONSTRAINT "reporting_records_status_valid" CHECK ("reporting_records"."status" in ('waiting', 'approved', 'rejected')),
	CONSTRAINT "reporting_records_utm_length_valid" CHECK (coalesce(length("reporting_records"."utm_source"), 0) <= 200 and coalesce(length("reporting_records"."utm_medium"), 0) <= 200 and coalesce(length("reporting_records"."utm_campaign"), 0) <= 200 and coalesce(length("reporting_records"."utm_content"), 0) <= 200)
);
--> statement-breakpoint
ALTER TABLE "reporting_records" ADD CONSTRAINT "reporting_records_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reporting_records_submitted_at_idx" ON "reporting_records" USING btree ("submitted_at");