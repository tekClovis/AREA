CREATE TABLE "oauth_state" (
	"state_hash" "bytea" PRIMARY KEY NOT NULL,
	"user_id" uuid,
	"purpose" text NOT NULL,
	"provider" text NOT NULL,
	"client" text NOT NULL,
	"code_verifier" text NOT NULL,
	"app_code_challenge" text,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "oauth_state_purpose_check" CHECK ("oauth_state"."purpose" IN ('login', 'connect')),
	CONSTRAINT "oauth_state_client_check" CHECK ("oauth_state"."client" IN ('web', 'mobile')),
	CONSTRAINT "oauth_state_user_check" CHECK (("oauth_state"."purpose" = 'login') = ("oauth_state"."user_id" IS NULL)),
	CONSTRAINT "oauth_state_challenge_check" CHECK (("oauth_state"."purpose" = 'login' AND "oauth_state"."client" = 'mobile') = ("oauth_state"."app_code_challenge" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "service_connection" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"external_account_id" text,
	"access_token_enc" "bytea",
	"refresh_token_enc" "bytea",
	"access_expires_at" timestamp with time zone,
	"needs_reauth" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "service_connection_user_id_provider_key" UNIQUE("user_id","provider")
);
--> statement-breakpoint
ALTER TABLE "oauth_state" ADD CONSTRAINT "oauth_state_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_connection" ADD CONSTRAINT "service_connection_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "oauth_state_user_idx" ON "oauth_state" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "service_connection_telegram_idx" ON "service_connection" USING btree ("external_account_id") WHERE "service_connection"."provider" = 'telegram';