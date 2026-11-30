-- Custom SQL migration file, put your code below! --
-- The customer activity log is append-only (Norma § 4, docs/spec/07 § 3): a correction is a new entry, never an update.
CREATE TRIGGER "customer_activities_no_update_delete" BEFORE UPDATE OR DELETE ON "modulus"."customer_activities" FOR EACH ROW EXECUTE FUNCTION "modulus"."append_only"();
--> statement-breakpoint
CREATE TRIGGER "customer_activities_no_truncate" BEFORE TRUNCATE ON "modulus"."customer_activities" FOR EACH STATEMENT EXECUTE FUNCTION "modulus"."append_only"();
--> statement-breakpoint
-- An existing database (beta): a customer taken over from Keystone or with an order is a client (docs/spec/07 § 1).
UPDATE "modulus"."customers" SET "status" = 'client'
WHERE "source" = 'keystone' OR "id" IN (SELECT d."customer_id" FROM "modulus"."deals" d JOIN "modulus"."sold_configurations" c ON c."deal_id" = d."id");
