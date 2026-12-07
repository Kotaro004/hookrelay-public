ALTER TABLE "tenants" ADD COLUMN "api_key_hash" text;--> statement-breakpoint
ALTER TABLE "tenants" ADD CONSTRAINT "tenants_api_key_hash_unique" UNIQUE("api_key_hash");
