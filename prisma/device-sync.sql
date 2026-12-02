-- Additive development database setup. Review and run only against a separate DEV database.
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
