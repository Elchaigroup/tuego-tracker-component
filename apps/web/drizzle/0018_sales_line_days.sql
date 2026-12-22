CREATE TABLE "sales_line_days" (
	"date" date NOT NULL,
	"line" integer NOT NULL,
	"line_name" text NOT NULL,
	"leads" integer DEFAULT 0 NOT NULL,
	"drafts" integer DEFAULT 0 NOT NULL,
	"sent" integer DEFAULT 0 NOT NULL,
	"replies" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"origins" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"is_sample" boolean DEFAULT false NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sales_line_days_date_line_pk" PRIMARY KEY("date","line")
);
