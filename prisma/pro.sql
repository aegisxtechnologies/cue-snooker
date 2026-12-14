-- CueCloud Pro: plans, entitlement and payment records.
-- Additive and safe to re-run. DEVELOPMENT DATABASE ONLY: do not run this against production.
--   psql "<dev database url>" -f prisma/pro.sql
-- (or: pnpm exec prisma db execute --file prisma/pro.sql --schema prisma/schema.prisma)
-- Applied twice to the local development Postgres (container cue-sync-persistent-dev) and found re-runnable.

CREATE TABLE IF NOT EXISTS "ProPlan" (
 "key" TEXT PRIMARY KEY, "name" TEXT NOT NULL, "priceRs" INTEGER NOT NULL CHECK ("priceRs" >= 0),
 "period" TEXT NOT NULL CHECK ("period" IN ('none','month','year')),
 "maxClubs" INTEGER NOT NULL CHECK ("maxClubs" >= 1), "maxDevices" INTEGER NOT NULL CHECK ("maxDevices" >= 1),
 "maxStaff" INTEGER NOT NULL CHECK ("maxStaff" >= 0), "trialDays" INTEGER NOT NULL DEFAULT 0 CHECK ("trialDays" >= 0),
 "active" BOOLEAN NOT NULL DEFAULT true, "updatedBy" TEXT, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "ProSubscription" (
 "ownerSupabaseId" TEXT PRIMARY KEY, "planKey" TEXT NOT NULL REFERENCES "ProPlan"("key"),
 "status" TEXT NOT NULL CHECK ("status" IN ('trialing','active','past_due','cancel_scheduled','paused','expired')),
 "trialEndsAt" TIMESTAMP(3), "currentPeriodEnd" TIMESTAMP(3),
 "provider" TEXT NOT NULL CHECK ("provider" IN ('stub','google_play','manual')), "providerLabel" TEXT, "providerRef" TEXT,
 "priceSnapshotRs" INTEGER NOT NULL CHECK ("priceSnapshotRs" >= 0), "discountCode" TEXT, "activeClubId" TEXT,
 "cancelledAt" TIMESTAMP(3), "trialUsed" BOOLEAN NOT NULL DEFAULT false,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "ProPayment" (
 "id" TEXT PRIMARY KEY, "ownerSupabaseId" TEXT NOT NULL,
 "method" TEXT NOT NULL CHECK ("method" IN ('google_play','jazzcash','easypaisa','bank','cash')),
 "amountRs" INTEGER NOT NULL CHECK ("amountRs" >= 0), "receivedAt" TIMESTAMP(3) NOT NULL, "reference" TEXT,
 "periodStart" TIMESTAMP(3), "periodEnd" TIMESTAMP(3), "recordedBy" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "ProPayment_owner_receivedAt_idx" ON "ProPayment"("ownerSupabaseId","receivedAt");

CREATE TABLE IF NOT EXISTS "ProClub" (
 "id" TEXT PRIMARY KEY, "ownerSupabaseId" TEXT NOT NULL, "name" TEXT NOT NULL CHECK (char_length("name") BETWEEN 2 AND 80),
 "city" TEXT NOT NULL DEFAULT '', "address" TEXT NOT NULL DEFAULT '', "archivedAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "ProClub_owner_createdAt_idx" ON "ProClub"("ownerSupabaseId","createdAt");

-- Manual payments: where clubs send money. The switch is created OFF. The payment numbers are entered in the owner
-- console (never in git, never in the app); for local development only, prisma/pro-dev-seed.sql adds obviously fake ones.
CREATE TABLE IF NOT EXISTS "PlatformSwitch" (
 "key" TEXT PRIMARY KEY, "enabled" BOOLEAN NOT NULL DEFAULT false, "updatedBy" TEXT,
 "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "PlatformSwitch" ("key","enabled") VALUES ('manualPayments', false) ON CONFLICT ("key") DO NOTHING;

CREATE TABLE IF NOT EXISTS "PaymentMethodSetting" (
 "key" TEXT PRIMARY KEY CHECK ("key" IN ('easypaisa','jazzcash','bank','messages')),
 "enabled" BOOLEAN NOT NULL DEFAULT false, "data" JSONB NOT NULL DEFAULT '{}'::jsonb, "updatedBy" TEXT,
 "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- One payment code per owner ("CC-" and 4 digits; 5 or 6 if 4 run out). Unique, created once, never changed.
CREATE TABLE IF NOT EXISTS "ProPaymentCode" (
 "ownerSupabaseId" TEXT PRIMARY KEY, "code" TEXT NOT NULL UNIQUE CHECK ("code" ~ '^CC-[0-9]{4,6}$'),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Phones and tablets: labels the owner sees on the Devices screens. Additive, only if the device-sync tables exist.
DO $$
BEGIN
  IF to_regclass('public."DeviceSyncDevice"') IS NOT NULL THEN
    ALTER TABLE "DeviceSyncDevice" ADD COLUMN IF NOT EXISTS "name" TEXT NOT NULL DEFAULT '';
    ALTER TABLE "DeviceSyncDevice" ADD COLUMN IF NOT EXISTS "model" TEXT NOT NULL DEFAULT '';
    ALTER TABLE "DeviceSyncDevice" ADD COLUMN IF NOT EXISTS "appVersion" TEXT NOT NULL DEFAULT '';
    ALTER TABLE "DeviceSyncDevice" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
  END IF;
END $$;

-- Additional club projections and owner credentials are scoped by club.
DO $$
BEGIN
  IF to_regclass('public."DeviceSyncClub"') IS NOT NULL THEN
    ALTER TABLE "DeviceSyncClub" ADD COLUMN IF NOT EXISTS "proClubId" TEXT REFERENCES "ProClub"("id") ON DELETE RESTRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS "DeviceSyncClub_proClubId_key" ON "DeviceSyncClub"("proClubId");
  END IF;
  IF to_regclass('public."DeviceSyncStaff"') IS NOT NULL THEN
    CREATE UNIQUE INDEX IF NOT EXISTS "DeviceSyncStaff_clubId_supabaseId_key" ON "DeviceSyncStaff"("clubId", "supabaseId");
    CREATE INDEX IF NOT EXISTS "DeviceSyncStaff_supabaseId_idx" ON "DeviceSyncStaff"("supabaseId");
    ALTER TABLE "DeviceSyncStaff" DROP CONSTRAINT IF EXISTS "DeviceSyncStaff_supabaseId_key";
    DROP INDEX IF EXISTS "DeviceSyncStaff_supabaseId_key";
  END IF;
END $$;

-- Shared-phone PIN controls and shifts for owner-registered clubs.
DO $$
BEGIN
  IF to_regclass('public."DeviceSyncStaff"') IS NOT NULL THEN
    ALTER TABLE "DeviceSyncStaff" ADD COLUMN IF NOT EXISTS "phone" TEXT NOT NULL DEFAULT '';
    ALTER TABLE "DeviceSyncStaff" ADD COLUMN IF NOT EXISTS "teamGroupId" TEXT;
    CREATE INDEX IF NOT EXISTS "DeviceSyncStaff_teamGroupId_idx" ON "DeviceSyncStaff"("teamGroupId");
    ALTER TABLE "DeviceSyncStaff" ADD COLUMN IF NOT EXISTS "pinHash" TEXT;
    ALTER TABLE "DeviceSyncStaff" ADD COLUMN IF NOT EXISTS "pinFailures" INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE "DeviceSyncStaff" ADD COLUMN IF NOT EXISTS "pinLockedUntil" TIMESTAMP(3);
    ALTER TABLE "DeviceSyncStaff" ADD COLUMN IF NOT EXISTS "pinLockLevel" INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE "DeviceSyncDevice" ADD COLUMN IF NOT EXISTS "pinFailures" INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE "DeviceSyncDevice" ADD COLUMN IF NOT EXISTS "pinLockedUntil" TIMESTAMP(3);
    ALTER TABLE "DeviceSyncDevice" ADD COLUMN IF NOT EXISTS "pinLockLevel" INTEGER NOT NULL DEFAULT 0;
    CREATE TABLE IF NOT EXISTS "DeviceSyncShift" (
      "id" TEXT PRIMARY KEY, "clubId" TEXT NOT NULL REFERENCES "DeviceSyncClub"("id"),
      "staffId" TEXT NOT NULL REFERENCES "DeviceSyncStaff"("id"),
      "deviceId" TEXT NOT NULL REFERENCES "DeviceSyncDevice"("id"),
      "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "endedAt" TIMESTAMP(3), "cashHandedOver" INTEGER
    );
    CREATE INDEX IF NOT EXISTS "DeviceSyncShift_clubId_startedAt_idx" ON "DeviceSyncShift"("clubId","startedAt");
    CREATE UNIQUE INDEX IF NOT EXISTS "DeviceSyncShift_one_open_per_device_staff" ON "DeviceSyncShift"("clubId","staffId","deviceId") WHERE "endedAt" IS NULL;
    ALTER TABLE "DeviceSyncShift" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "DeviceSyncShift" FORCE ROW LEVEL SECURITY;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN REVOKE ALL ON "DeviceSyncShift" FROM anon; END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN REVOKE ALL ON "DeviceSyncShift" FROM authenticated; END IF;
  END IF;
END $$;

-- Cloud snapshots and summary settings belong to the device-sync club, including additional clubs.
DO $$ BEGIN
IF to_regclass('public."DeviceSyncClub"') IS NOT NULL THEN
CREATE TABLE IF NOT EXISTS "ProCloudBackup" (
  "id" TEXT PRIMARY KEY, "clubId" TEXT NOT NULL REFERENCES "DeviceSyncClub"("id") ON DELETE CASCADE,
  "kind" TEXT NOT NULL CHECK ("kind" IN ('auto','manual','pre_restore')), "dayKey" TEXT,
  "revision" INTEGER NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "sizeBytes" INTEGER NOT NULL, "billCount" INTEGER NOT NULL, "dayCount" INTEGER NOT NULL,
  "checksum" TEXT NOT NULL, "payload" BYTEA NOT NULL, UNIQUE ("clubId","dayKey")
);
CREATE INDEX IF NOT EXISTS "ProCloudBackup_clubId_kind_createdAt_idx" ON "ProCloudBackup"("clubId","kind","createdAt");
CREATE TABLE IF NOT EXISTS "ProSummarySetting" (
  "clubId" TEXT PRIMARY KEY REFERENCES "DeviceSyncClub"("id") ON DELETE CASCADE,
  "enabled" BOOLEAN NOT NULL DEFAULT false, "revision" INTEGER NOT NULL DEFAULT 0,
  "config" JSONB NOT NULL, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS "ProSummaryDelivery" (
  "id" TEXT PRIMARY KEY, "clubId" TEXT NOT NULL REFERENCES "DeviceSyncClub"("id") ON DELETE CASCADE,
  "dayKey" TEXT, "recipientKey" TEXT NOT NULL, "status" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE ("clubId","dayKey","recipientKey")
);
CREATE INDEX IF NOT EXISTS "ProSummaryDelivery_clubId_createdAt_idx" ON "ProSummaryDelivery"("clubId","createdAt");
END IF;
END $$;

-- Placeholder prices and limits. The owner console edits these rows; nothing else hard-codes them.
INSERT INTO "ProPlan" ("key","name","priceRs","period","maxClubs","maxDevices","maxStaff","trialDays") VALUES
 ('free','Free',0,'none',1,1,0,0),
 ('pro_monthly','Pro monthly',2500,'month',3,5,10,14),
 ('pro_yearly','Pro yearly',25000,'year',3,5,10,14)
ON CONFLICT ("key") DO NOTHING;

-- Same lock-down as every other table (see rls-policies.sql): RLS on and forced, no policies, no client grants.
-- All access goes through the API routes with the server connection.
DO $$
DECLARE target text;
BEGIN
  FOREACH target IN ARRAY ARRAY['ProPlan','ProSubscription','ProPayment','ProClub','PlatformSwitch','PaymentMethodSetting','ProPaymentCode','ProCloudBackup','ProSummarySetting','ProSummaryDelivery'] LOOP
    IF to_regclass(format('public.%I', target)) IS NULL THEN CONTINUE; END IF;
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', target);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', target);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN EXECUTE format('REVOKE ALL ON public.%I FROM anon', target); END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN EXECUTE format('REVOKE ALL ON public.%I FROM authenticated', target); END IF;
  END LOOP;
END $$;
