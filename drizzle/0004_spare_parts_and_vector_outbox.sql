CREATE TABLE "modulus"."deal_parts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"deal_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"article" text NOT NULL,
	"designation" text NOT NULL,
	"quantity" double precision NOT NULL,
	"unit" text DEFAULT 'u' NOT NULL,
	"unit_sale_keur" double precision,
	"lead_weeks" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "deal_parts_article_check" CHECK ("modulus"."deal_parts"."article" ~ '^ART-[0-9]{6}$'),
	CONSTRAINT "deal_parts_designation_check" CHECK (btrim("modulus"."deal_parts"."designation") <> ''),
	CONSTRAINT "deal_parts_values_check" CHECK ("modulus"."deal_parts"."number" between 1 and 999 and "modulus"."deal_parts"."quantity" > 0 and "modulus"."deal_parts"."quantity" <= 100000 and "modulus"."deal_parts"."lead_weeks" between 0 and 104),
	CONSTRAINT "deal_parts_unit_check" CHECK ("modulus"."deal_parts"."unit" in ('u', 'lot', 'm', 'kg', 'l', 'h')),
	CONSTRAINT "deal_parts_sale_check" CHECK ("modulus"."deal_parts"."unit_sale_keur" is null or "modulus"."deal_parts"."unit_sale_keur" > 0)
);
--> statement-breakpoint
ALTER TABLE "modulus"."outbox" DROP CONSTRAINT "outbox_target_check";--> statement-breakpoint
ALTER TABLE "modulus"."outbox" DROP CONSTRAINT "outbox_kind_check";--> statement-breakpoint
ALTER TABLE "modulus"."outbox" DROP CONSTRAINT "outbox_state_check";--> statement-breakpoint
ALTER TABLE "modulus"."deals" ADD COLUMN "kind" text DEFAULT 'machines' NOT NULL;--> statement-breakpoint
ALTER TABLE "modulus"."outbox" ADD COLUMN "attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "modulus"."outbox" ADD COLUMN "next_try_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "modulus"."outbox" ADD COLUMN "last_error" text;--> statement-breakpoint
ALTER TABLE "modulus"."outbox" ADD COLUMN "sent_via" text;--> statement-breakpoint
ALTER TABLE "modulus"."sold_configurations" ADD COLUMN "chrono_number" text;--> statement-breakpoint
ALTER TABLE "modulus"."sold_configurations" ADD COLUMN "needed_on" date;--> statement-breakpoint
ALTER TABLE "modulus"."deal_parts" ADD CONSTRAINT "deal_parts_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "modulus"."deals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "deal_parts_number_idx" ON "modulus"."deal_parts" USING btree ("deal_id","number");--> statement-breakpoint
CREATE INDEX "outbox_pending_idx" ON "modulus"."outbox" USING btree ("target","state");--> statement-breakpoint
CREATE UNIQUE INDEX "outbox_vector_once_idx" ON "modulus"."outbox" USING btree ("object_ref") WHERE "modulus"."outbox"."target" = 'vector';--> statement-breakpoint
ALTER TABLE "modulus"."deals" ADD CONSTRAINT "deals_kind_check" CHECK ("modulus"."deals"."kind" in ('machines', 'spare_parts'));--> statement-breakpoint
ALTER TABLE "modulus"."deals" ADD CONSTRAINT "deals_kind_case_check" CHECK ("modulus"."deals"."kind" = 'machines' or "modulus"."deals"."sale_case" <> 1);--> statement-breakpoint
ALTER TABLE "modulus"."outbox" ADD CONSTRAINT "outbox_attempts_check" CHECK ("modulus"."outbox"."attempts" >= 0 and ("modulus"."outbox"."state" <> 'refused' or ("modulus"."outbox"."attempts" > 0 and "modulus"."outbox"."last_error" is not null)));--> statement-breakpoint
ALTER TABLE "modulus"."outbox" ADD CONSTRAINT "outbox_error_check" CHECK ("modulus"."outbox"."last_error" is null or btrim("modulus"."outbox"."last_error") <> '');--> statement-breakpoint
ALTER TABLE "modulus"."outbox" ADD CONSTRAINT "outbox_via_check" CHECK (("modulus"."outbox"."sent_via" is null or "modulus"."outbox"."sent_via" in ('simulation', 'api')) and ("modulus"."outbox"."target" <> 'vector' or ("modulus"."outbox"."state" = 'sent') = ("modulus"."outbox"."sent_via" is not null)));--> statement-breakpoint
ALTER TABLE "modulus"."outbox" ADD CONSTRAINT "outbox_result_check" CHECK ("modulus"."outbox"."result_ref" is null or btrim("modulus"."outbox"."result_ref") <> '');--> statement-breakpoint
ALTER TABLE "modulus"."outbox" ADD CONSTRAINT "outbox_target_check" CHECK ("modulus"."outbox"."target" in ('codex', 'vector'));--> statement-breakpoint
ALTER TABLE "modulus"."outbox" ADD CONSTRAINT "outbox_kind_check" CHECK (("modulus"."outbox"."target" = 'codex' and "modulus"."outbox"."kind" in ('offer_pdf', 'questionnaire_pdf')) or ("modulus"."outbox"."target" = 'vector' and "modulus"."outbox"."kind" = 'shipment_request'));--> statement-breakpoint
ALTER TABLE "modulus"."outbox" ADD CONSTRAINT "outbox_state_check" CHECK ("modulus"."outbox"."state" in ('pending', 'sent', 'failed', 'refused'));--> statement-breakpoint
ALTER TABLE "modulus"."sold_configurations" ADD CONSTRAINT "sold_configurations_chrono_check" CHECK (("modulus"."sold_configurations"."chrono_number" is null or ("modulus"."sold_configurations"."chrono_number" ~ '^[A-Z]{3}-[0-9]{3,4}$' and "modulus"."sold_configurations"."keystone_project" is null))
    and ("modulus"."sold_configurations"."needed_on" is null or "modulus"."sold_configurations"."needed_on" >= "modulus"."sold_configurations"."ordered_on"));