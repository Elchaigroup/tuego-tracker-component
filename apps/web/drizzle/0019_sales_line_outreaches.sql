ALTER TABLE "sales_line_days" DROP CONSTRAINT "sales_line_days_date_line_pk";--> statement-breakpoint
ALTER TABLE "sales_line_days" RENAME COLUMN "line" TO "line_order";--> statement-breakpoint
ALTER TABLE "sales_line_days" ALTER COLUMN "line_order" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_line_days" RENAME COLUMN "line_name" TO "outreach_name";--> statement-breakpoint
ALTER TABLE "sales_line_days" ADD COLUMN "outreach_id" text;--> statement-breakpoint
UPDATE "sales_line_days" SET "outreach_id" = 'sample-nfc-' || "line_order";--> statement-breakpoint
ALTER TABLE "sales_line_days" ALTER COLUMN "outreach_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_line_days" ADD COLUMN "qualified" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_line_days" ADD COLUMN "walkthroughs" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_line_days" ADD COLUMN "verifications" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_line_days" ADD COLUMN "credits" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_line_days" ADD CONSTRAINT "sales_line_days_date_outreach_id_pk" PRIMARY KEY("date","outreach_id");
