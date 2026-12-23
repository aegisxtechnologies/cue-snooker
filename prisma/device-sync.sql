-- Additive development database setup. Review and run only against a separate DEV database.
-- Staff authentication changes are below the original projection tables.
CREATE TABLE IF NOT EXISTS "DeviceSyncClub" (
 "id" TEXT PRIMARY KEY, "name" TEXT NOT NULL, "revision" INTEGER NOT NULL DEFAULT 0, "state" JSONB NOT NULL
);
CREATE TABLE IF NOT EXISTS "DeviceSyncDevice" (
 "id" TEXT PRIMARY KEY, "clubId" TEXT NOT NULL REFERENCES "DeviceSyncClub"("id"),
 "tokenHash" TEXT NOT NULL UNIQUE, "lastSeen" TIMESTAMP(3), "revoked" BOOLEAN NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS "DeviceSyncDevice_clubId_idx" ON "DeviceSyncDevice"("clubId");
CREATE TABLE IF NOT EXISTS "DeviceSyncReceipt" (
 "clubId" TEXT NOT NULL REFERENCES "DeviceSyncClub"("id"), "eventId" TEXT NOT NULL,
 "deviceId" TEXT NOT NULL, "digest" TEXT NOT NULL, PRIMARY KEY ("clubId","eventId")
);
ALTER TABLE "DeviceSyncClub" ADD COLUMN IF NOT EXISTS "staffRequired" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "DeviceSyncDevice" ADD COLUMN IF NOT EXISTS "loginFailures" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "DeviceSyncDevice" ADD COLUMN IF NOT EXISTS "loginLockedUntil" TIMESTAMP(3);
ALTER TABLE "DeviceSyncReceipt" ADD COLUMN IF NOT EXISTS "actorId" TEXT;
ALTER TABLE "DeviceSyncReceipt" ADD COLUMN IF NOT EXISTS "staffSessionId" TEXT;
ALTER TABLE "DeviceSyncReceipt" ADD COLUMN IF NOT EXISTS "action" TEXT;
CREATE TABLE IF NOT EXISTS "DeviceSyncStaff" (
 "id" TEXT PRIMARY KEY, "clubId" TEXT NOT NULL REFERENCES "DeviceSyncClub"("id"),
 "username" TEXT NOT NULL, "name" TEXT NOT NULL, "role" TEXT NOT NULL CHECK ("role" IN ('owner','manager','staff')),
 "passwordHash" TEXT NOT NULL, "disabled" BOOLEAN NOT NULL DEFAULT false, "authVersion" INTEGER NOT NULL DEFAULT 1,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE("clubId","username")
);
CREATE INDEX IF NOT EXISTS "DeviceSyncStaff_clubId_idx" ON "DeviceSyncStaff"("clubId");
CREATE TABLE IF NOT EXISTS "DeviceSyncStaffSession" (
 "id" TEXT PRIMARY KEY, "staffId" TEXT NOT NULL REFERENCES "DeviceSyncStaff"("id"),
 "deviceId" TEXT NOT NULL REFERENCES "DeviceSyncDevice"("id"), "tokenHash" TEXT NOT NULL UNIQUE,
 "authVersion" INTEGER NOT NULL, "expiresAt" TIMESTAMP(3) NOT NULL,
 "revoked" BOOLEAN NOT NULL DEFAULT false, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "DeviceSyncStaffSession_staffId_idx" ON "DeviceSyncStaffSession"("staffId");
CREATE INDEX IF NOT EXISTS "DeviceSyncStaffSession_deviceId_idx" ON "DeviceSyncStaffSession"("deviceId");
CREATE TABLE IF NOT EXISTS "DeviceSyncAccessAudit" (
 "id" TEXT PRIMARY KEY, "clubId" TEXT NOT NULL REFERENCES "DeviceSyncClub"("id") ON DELETE CASCADE,
 "actorId" TEXT, "deviceId" TEXT, "action" TEXT NOT NULL, "targetId" TEXT,
 "details" JSONB NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "DeviceSyncAccessAudit_clubId_createdAt_idx" ON "DeviceSyncAccessAudit"("clubId","createdAt");
-- Owner sign-in with the website (Supabase Auth) account links the two club models.
ALTER TABLE "DeviceSyncClub" ADD COLUMN IF NOT EXISTS "websiteClubId" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "DeviceSyncClub_websiteClubId_key" ON "DeviceSyncClub"("websiteClubId");
ALTER TABLE "DeviceSyncStaff" ADD COLUMN IF NOT EXISTS "supabaseId" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "DeviceSyncStaff_clubId_supabaseId_key" ON "DeviceSyncStaff"("clubId","supabaseId");
CREATE INDEX IF NOT EXISTS "DeviceSyncStaff_supabaseId_idx" ON "DeviceSyncStaff"("supabaseId");
-- Owner console figures (tables, bills, recent sales per day) saved at sync, so console pages skip the full bill history.
-- A cache tagged with the revision it came from; the server recomputes it when it is missing or stale.
ALTER TABLE "DeviceSyncClub" ADD COLUMN IF NOT EXISTS "stats" JSONB;
