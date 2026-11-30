CREATE TABLE "modulus"."customer_activities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"deal_id" uuid,
	"contact_id" uuid,
	"kind" text NOT NULL,
	"occurred_on" date NOT NULL,
	"subject" text NOT NULL,
	"body" text,
	"next_step" text,
	"next_step_on" date,
	"author_id" uuid,
	"author_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customer_activities_kind_check" CHECK ("modulus"."customer_activities"."kind" in ('call', 'meeting', 'visit', 'email', 'note')),
	CONSTRAINT "customer_activities_text_check" CHECK (btrim("modulus"."customer_activities"."subject") <> '' and btrim("modulus"."customer_activities"."author_name") <> '' and ("modulus"."customer_activities"."body" is null or btrim("modulus"."customer_activities"."body") <> '')),
	CONSTRAINT "customer_activities_next_check" CHECK (("modulus"."customer_activities"."next_step" is null or btrim("modulus"."customer_activities"."next_step") <> '') and ("modulus"."customer_activities"."next_step_on" is null or ("modulus"."customer_activities"."next_step" is not null and "modulus"."customer_activities"."next_step_on" >= "modulus"."customer_activities"."occurred_on")))
);
--> statement-breakpoint
CREATE TABLE "modulus"."customer_contacts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"site_id" uuid,
	"full_name" text NOT NULL,
	"job_title" text NOT NULL,
	"role" text NOT NULL,
	"email" text,
	"phone" text,
	"main" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	"archive_reason" text,
	CONSTRAINT "customer_contacts_text_check" CHECK (btrim("modulus"."customer_contacts"."full_name") <> '' and btrim("modulus"."customer_contacts"."job_title") <> ''),
	CONSTRAINT "customer_contacts_role_check" CHECK ("modulus"."customer_contacts"."role" in ('decision_maker', 'technical', 'purchasing', 'operations', 'hse', 'other')),
	CONSTRAINT "customer_contacts_email_check" CHECK ("modulus"."customer_contacts"."email" is null or "modulus"."customer_contacts"."email" ~ '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'),
	CONSTRAINT "customer_contacts_phone_check" CHECK ("modulus"."customer_contacts"."phone" is null or "modulus"."customer_contacts"."phone" ~ '^\+?[0-9][0-9 ().-]{5,23}$'),
	CONSTRAINT "customer_contacts_archive_check" CHECK (("modulus"."customer_contacts"."archived_at" is null) = ("modulus"."customer_contacts"."archive_reason" is null) and ("modulus"."customer_contacts"."archive_reason" is null or btrim("modulus"."customer_contacts"."archive_reason") <> '')
    and ("modulus"."customer_contacts"."archived_at" is null or not "modulus"."customer_contacts"."main"))
);
--> statement-breakpoint
CREATE TABLE "modulus"."customer_sites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"country" text NOT NULL,
	"city" text,
	"altitude_m" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	"archive_reason" text,
	CONSTRAINT "customer_sites_code_check" CHECK ("modulus"."customer_sites"."code" ~ '^[A-Z0-9][A-Z0-9-]{1,23}$'),
	CONSTRAINT "customer_sites_name_check" CHECK (btrim("modulus"."customer_sites"."name") <> '' and ("modulus"."customer_sites"."city" is null or btrim("modulus"."customer_sites"."city") <> '')),
	CONSTRAINT "customer_sites_kind_check" CHECK ("modulus"."customer_sites"."kind" in ('open_pit_mine', 'underground_mine', 'quarry', 'plant', 'depot', 'office')),
	CONSTRAINT "customer_sites_country_check" CHECK ("modulus"."customer_sites"."country" ~ '^[A-Z]{2}$'),
	CONSTRAINT "customer_sites_altitude_check" CHECK ("modulus"."customer_sites"."altitude_m" is null or "modulus"."customer_sites"."altitude_m" between -500 and 6000),
	CONSTRAINT "customer_sites_archive_check" CHECK (("modulus"."customer_sites"."archived_at" is null) = ("modulus"."customer_sites"."archive_reason" is null) and ("modulus"."customer_sites"."archive_reason" is null or btrim("modulus"."customer_sites"."archive_reason") <> ''))
);
--> statement-breakpoint
ALTER TABLE "modulus"."deals" DROP CONSTRAINT "deals_capex_check";--> statement-breakpoint
ALTER TABLE "modulus"."quote_requests" DROP CONSTRAINT "quote_requests_capex_check";--> statement-breakpoint
ALTER TABLE "modulus"."customers" ADD COLUMN "status" text DEFAULT 'prospect' NOT NULL;--> statement-breakpoint
ALTER TABLE "modulus"."customers" ADD COLUMN "segment" text DEFAULT 'other' NOT NULL;--> statement-breakpoint
ALTER TABLE "modulus"."customers" ADD COLUMN "owner_id" uuid;--> statement-breakpoint
ALTER TABLE "modulus"."customers" ADD COLUMN "owner_name" text;--> statement-breakpoint
ALTER TABLE "modulus"."customers" ADD COLUMN "code3" text;--> statement-breakpoint
ALTER TABLE "modulus"."customers" ADD COLUMN "subsidiary_code" text;--> statement-breakpoint
ALTER TABLE "modulus"."customers" ADD COLUMN "legal_name" text;--> statement-breakpoint
ALTER TABLE "modulus"."customers" ADD COLUMN "vat_number" text;--> statement-breakpoint
ALTER TABLE "modulus"."customers" ADD COLUMN "city" text;--> statement-breakpoint
ALTER TABLE "modulus"."customers" ADD COLUMN "website" text;--> statement-breakpoint
ALTER TABLE "modulus"."customers" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "modulus"."customers" ADD COLUMN "archived_by_name" text;--> statement-breakpoint
ALTER TABLE "modulus"."customers" ADD COLUMN "archive_reason" text;--> statement-breakpoint
ALTER TABLE "modulus"."deals" ADD COLUMN "customer_site_id" uuid;--> statement-breakpoint
ALTER TABLE "modulus"."customer_activities" ADD CONSTRAINT "customer_activities_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "modulus"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modulus"."customer_activities" ADD CONSTRAINT "customer_activities_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "modulus"."deals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modulus"."customer_activities" ADD CONSTRAINT "customer_activities_contact_id_customer_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "modulus"."customer_contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modulus"."customer_activities" ADD CONSTRAINT "customer_activities_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "modulus"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modulus"."customer_contacts" ADD CONSTRAINT "customer_contacts_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "modulus"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modulus"."customer_contacts" ADD CONSTRAINT "customer_contacts_site_id_customer_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "modulus"."customer_sites"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modulus"."customer_sites" ADD CONSTRAINT "customer_sites_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "modulus"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "customer_activities_customer_idx" ON "modulus"."customer_activities" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "customer_contacts_customer_idx" ON "modulus"."customer_contacts" USING btree ("customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "customer_contacts_one_main_idx" ON "modulus"."customer_contacts" USING btree ("customer_id") WHERE "modulus"."customer_contacts"."main" and "modulus"."customer_contacts"."archived_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "customer_sites_code_idx" ON "modulus"."customer_sites" USING btree ("customer_id","code");--> statement-breakpoint
ALTER TABLE "modulus"."customers" ADD CONSTRAINT "customers_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "modulus"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modulus"."deals" ADD CONSTRAINT "deals_customer_site_id_customer_sites_id_fk" FOREIGN KEY ("customer_site_id") REFERENCES "modulus"."customer_sites"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modulus"."customers" ADD CONSTRAINT "customers_code3_unique" UNIQUE("code3");--> statement-breakpoint
ALTER TABLE "modulus"."customers" ADD CONSTRAINT "customers_status_check" CHECK ("modulus"."customers"."status" in ('prospect', 'client'));--> statement-breakpoint
ALTER TABLE "modulus"."customers" ADD CONSTRAINT "customers_segment_check" CHECK ("modulus"."customers"."segment" in ('open_pit', 'underground', 'quarry', 'construction', 'explosives', 'other'));--> statement-breakpoint
ALTER TABLE "modulus"."customers" ADD CONSTRAINT "customers_owner_check" CHECK (("modulus"."customers"."owner_id" is null) = ("modulus"."customers"."owner_name" is null) and ("modulus"."customers"."owner_name" is null or btrim("modulus"."customers"."owner_name") <> ''));--> statement-breakpoint
ALTER TABLE "modulus"."customers" ADD CONSTRAINT "customers_code3_check" CHECK ("modulus"."customers"."code3" is null or "modulus"."customers"."code3" ~ '^[A-Z]{3}$');--> statement-breakpoint
ALTER TABLE "modulus"."customers" ADD CONSTRAINT "customers_subsidiary_check" CHECK ("modulus"."customers"."subsidiary_code" is null or ("modulus"."customers"."kind" = 'subsidiary' and "modulus"."customers"."subsidiary_code" ~ '^[A-Z]{3}$'));--> statement-breakpoint
ALTER TABLE "modulus"."customers" ADD CONSTRAINT "customers_vat_check" CHECK ("modulus"."customers"."vat_number" is null or "modulus"."customers"."vat_number" ~ '^[A-Z]{2}[A-Z0-9]{2,14}$');--> statement-breakpoint
ALTER TABLE "modulus"."customers" ADD CONSTRAINT "customers_text_check" CHECK (("modulus"."customers"."legal_name" is null or btrim("modulus"."customers"."legal_name") <> '') and ("modulus"."customers"."city" is null or btrim("modulus"."customers"."city") <> '')
    and ("modulus"."customers"."website" is null or "modulus"."customers"."website" ~ '^https?://[^ ]+$'));--> statement-breakpoint
ALTER TABLE "modulus"."customers" ADD CONSTRAINT "customers_archive_check" CHECK (("modulus"."customers"."archived_at" is null) = ("modulus"."customers"."archived_by_name" is null) and ("modulus"."customers"."archived_at" is null) = ("modulus"."customers"."archive_reason" is null)
    and ("modulus"."customers"."archive_reason" is null or btrim("modulus"."customers"."archive_reason") <> ''));--> statement-breakpoint
ALTER TABLE "modulus"."deals" ADD CONSTRAINT "deals_capex_check" CHECK ("modulus"."deals"."capex_need" is null or "modulus"."deals"."capex_need" ~ '^CPX-([A-Z]{3}-[0-9]{4}-[0-9]{2}|[0-9]{4}-[0-9]{3})\/B[0-9]{2}$');--> statement-breakpoint
ALTER TABLE "modulus"."quote_requests" ADD CONSTRAINT "quote_requests_capex_check" CHECK ("modulus"."quote_requests"."capex_need" is null or "modulus"."quote_requests"."capex_need" ~ '^CPX-([A-Z]{3}-[0-9]{4}-[0-9]{2}|[0-9]{4}-[0-9]{3})\/B[0-9]{2}$');