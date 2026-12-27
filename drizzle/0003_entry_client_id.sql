ALTER TABLE "entries" ADD COLUMN "client_id" text;--> statement-breakpoint
CREATE UNIQUE INDEX "entries_user_client_id_uq" ON "entries" USING btree ("user_id","client_id");