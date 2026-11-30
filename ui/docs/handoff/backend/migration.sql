-- Native clients: device sessions, one-time auth codes, client recording ids, consent notice version.
-- Proposed as services/web/prisma/migrations/<UTC timestamp>_native_clients/migration.sql
--
-- ADDITIVE ONLY (docs/handoff/backend/README.md, BC-1):
--   * new nullable or defaulted columns, one new table, new indexes, one new foreign key;
--   * no drop, rename, type change, constraint tightening or backfill of any existing column or row;
--   * every statement is idempotent (IF NOT EXISTS / guarded DO block), so a re-run or a partially applied
--     run is harmless, and the previous release of the app runs unchanged against the migrated schema.
-- Generated from schema.prisma changes with `prisma migrate diff` and verified by
-- scripts/backend-verify (apply on a baseline of all existing migrations, then diff = no new drift).
-- NOTE: scripts/backend-verify lives in the APPS repo (spreix-notetaker-apps), NOT in the backend repo. It runs only against
-- a scratch Postgres on 127.0.0.1 and aborts on any other DATABASE_URL (see README "Verifying the migration").
-- Last run 2026-10-20 on a baseline of 44 migrations (the deploy checkout, which includes 20261020000001_embeddings_1024):
-- applies, re-runs cleanly, no new drift. The earlier "43" came from an older checkout without embeddings_1024.
--
-- Operational notes:
--   * sessions.kind NOT NULL DEFAULT 'web' is metadata-only on PostgreSQL 11+ (production is pgvector/pgvector:pg16): no table rewrite.
--   * CREATE UNIQUE INDEX on recordings(user_id, client_recording_id) takes a brief SHARE lock on `recordings`
--     while it scans; every existing row has NULL there, so it is a plain scan and unique violations are impossible.
--     (CONCURRENTLY is not usable inside Prisma's migration transaction.) Apply in a quiet minute if the table is very large.

-- AlterTable: device sessions
ALTER TABLE "sessions" ADD COLUMN IF NOT EXISTS "kind" VARCHAR(16) NOT NULL DEFAULT 'web';
ALTER TABLE "sessions" ADD COLUMN IF NOT EXISTS "device_name" VARCHAR(120);
ALTER TABLE "sessions" ADD COLUMN IF NOT EXISTS "platform" VARCHAR(16);
ALTER TABLE "sessions" ADD COLUMN IF NOT EXISTS "app_version" VARCHAR(32);
ALTER TABLE "sessions" ADD COLUMN IF NOT EXISTS "previous_token_hash" VARCHAR(64);
ALTER TABLE "sessions" ADD COLUMN IF NOT EXISTS "rotated_at" TIMESTAMPTZ;

-- AlterTable: idempotency key for native recording creation
ALTER TABLE "recordings" ADD COLUMN IF NOT EXISTS "client_recording_id" UUID;

-- AlterTable: client-written consent notices
ALTER TABLE "recording_consent_notices" ADD COLUMN IF NOT EXISTS "locale" VARCHAR(16);
ALTER TABLE "recording_consent_notices" ADD COLUMN IF NOT EXISTS "notice_version" VARCHAR(32);

-- CreateTable: one-time OAuth authorization codes
CREATE TABLE IF NOT EXISTS "device_auth_codes" (
    "id" UUID NOT NULL,
    "code_hash" VARCHAR(64) NOT NULL,
    "user_id" UUID NOT NULL,
    "code_challenge" VARCHAR(128) NOT NULL,
    "redirect_uri" VARCHAR(512) NOT NULL,
    "platform" VARCHAR(16) NOT NULL,
    "device_name" VARCHAR(120),
    "expires_at" TIMESTAMPTZ NOT NULL,
    "consumed_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "device_auth_codes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "device_auth_codes_code_hash_key" ON "device_auth_codes"("code_hash");
CREATE INDEX IF NOT EXISTS "device_auth_codes_expires_at_idx" ON "device_auth_codes"("expires_at");
CREATE INDEX IF NOT EXISTS "sessions_previous_token_hash_idx" ON "sessions"("previous_token_hash");
CREATE UNIQUE INDEX IF NOT EXISTS "recordings_user_id_client_recording_id_key" ON "recordings"("user_id", "client_recording_id");

-- AddForeignKey (no IF NOT EXISTS for constraints: guard it)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'device_auth_codes_user_id_fkey') THEN
    ALTER TABLE "device_auth_codes" ADD CONSTRAINT "device_auth_codes_user_id_fkey"
      FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- ROLLBACK (manual; NOT part of the migration). Safe at any time because nothing existing depends on these objects:
--   DROP TABLE IF EXISTS "device_auth_codes";
--   DROP INDEX IF EXISTS "sessions_previous_token_hash_idx";
--   DROP INDEX IF EXISTS "recordings_user_id_client_recording_id_key";
--   ALTER TABLE "sessions" DROP COLUMN IF EXISTS "kind", DROP COLUMN IF EXISTS "device_name", DROP COLUMN IF EXISTS "platform",
--     DROP COLUMN IF EXISTS "app_version", DROP COLUMN IF EXISTS "previous_token_hash", DROP COLUMN IF EXISTS "rotated_at";
--   ALTER TABLE "recordings" DROP COLUMN IF EXISTS "client_recording_id";
--   ALTER TABLE "recording_consent_notices" DROP COLUMN IF EXISTS "locale", DROP COLUMN IF EXISTS "notice_version";
-- (Delete device sessions first if any exist: DELETE FROM "sessions" WHERE "kind" = 'device';)
