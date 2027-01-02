-- CueCloud owner console (Phase 7): support conversations, announcements, app version floor, leads, territories,
-- club locations and the Free-app "share my area and basic usage" record.
-- Additive and safe to re-run. DEVELOPMENT DATABASE ONLY: do not run this against production.
--   pnpm exec prisma db execute --file prisma/pro-console.sql --schema prisma/schema.prisma

-- Replies in a support request. The request itself stays in "SupportTicket".
CREATE TABLE IF NOT EXISTS "SupportMessage" (
 "id" TEXT PRIMARY KEY, "ticketId" TEXT NOT NULL REFERENCES "SupportTicket"("id") ON DELETE CASCADE,
 "author" TEXT NOT NULL CHECK ("author" IN ('owner','admin')), "body" TEXT NOT NULL CHECK (char_length("body") BETWEEN 1 AND 2000),
 "createdBy" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "SupportMessage_ticket_createdAt_idx" ON "SupportMessage"("ticketId","createdAt");

-- Small named settings. Row "minAppVersion": clubs on an older app version see an update screen (empty means no floor).
CREATE TABLE IF NOT EXISTS "ConsoleSetting" (
 "key" TEXT PRIMARY KEY, "value" TEXT NOT NULL DEFAULT '', "updatedBy" TEXT, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Messages shown inside the app. audience: everyone, Pro clubs only, or one city.
CREATE TABLE IF NOT EXISTS "ConsoleAnnouncement" (
 "id" TEXT PRIMARY KEY, "message" TEXT NOT NULL CHECK (char_length("message") BETWEEN 1 AND 280),
 "audience" TEXT NOT NULL CHECK ("audience" IN ('all','pro','city')), "city" TEXT NOT NULL DEFAULT '',
 "createdBy" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "endsAt" TIMESTAMP(3)
);
CREATE INDEX IF NOT EXISTS "ConsoleAnnouncement_createdAt_idx" ON "ConsoleAnnouncement"("createdAt");

-- Clubs the sales team plans to sign up.
CREATE TABLE IF NOT EXISTS "ConsoleLead" (
 "id" TEXT PRIMARY KEY, "name" TEXT NOT NULL CHECK (char_length("name") BETWEEN 2 AND 80),
 "city" TEXT NOT NULL DEFAULT '', "area" TEXT NOT NULL DEFAULT '', "rep" TEXT NOT NULL DEFAULT '', "note" TEXT NOT NULL DEFAULT '',
 "stage" TEXT NOT NULL CHECK ("stage" IN ('visit_planned','demo_done','on_trial','won','lost')),
 "createdBy" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "ConsoleLead_stage_idx" ON "ConsoleLead"("stage");

-- Your own target number of clubs and the sales rep for each city.
CREATE TABLE IF NOT EXISTS "ConsoleTerritory" (
 "city" TEXT PRIMARY KEY, "target" INTEGER NOT NULL DEFAULT 0 CHECK ("target" BETWEEN 0 AND 100000), "rep" TEXT NOT NULL DEFAULT '',
 "updatedBy" TEXT, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Where a club is. clubKey is a website club id or a Pro club id. Set by an administrator, or sent by the owner.
CREATE TABLE IF NOT EXISTS "ClubLocation" (
 "clubKey" TEXT PRIMARY KEY, "lat" DOUBLE PRECISION NOT NULL CHECK ("lat" BETWEEN -90 AND 90), "lng" DOUBLE PRECISION NOT NULL CHECK ("lng" BETWEEN -180 AND 180),
 "area" TEXT NOT NULL DEFAULT '', "source" TEXT NOT NULL DEFAULT 'admin' CHECK ("source" IN ('admin','owner')),
 "updatedBy" TEXT, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- A Free owner's choice to share their area and basic usage. Off unless the owner switched it on after signing in.
-- Only a city, an area, a position and counts are kept: never a customer name or phone number.
CREATE TABLE IF NOT EXISTS "OwnerShare" (
 "ownerSupabaseId" TEXT PRIMARY KEY, "shareUsage" BOOLEAN NOT NULL DEFAULT false,
 "clubName" TEXT NOT NULL DEFAULT '', "city" TEXT NOT NULL DEFAULT '', "area" TEXT NOT NULL DEFAULT '',
 "lat" DOUBLE PRECISION CHECK ("lat" BETWEEN -90 AND 90), "lng" DOUBLE PRECISION CHECK ("lng" BETWEEN -180 AND 180),
 "tables" INTEGER NOT NULL DEFAULT 0 CHECK ("tables" >= 0), "billsPerDay" DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK ("billsPerDay" >= 0),
 "appVersion" TEXT NOT NULL DEFAULT '', "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Discount codes. An owner applies one to their next manual payments: percentOff for `periods` billing periods.
CREATE TABLE IF NOT EXISTS "ConsoleDiscount" (
 "code" TEXT PRIMARY KEY CHECK ("code" ~ '^[A-Z0-9]{3,20}$'),
 "percentOff" INTEGER NOT NULL CHECK ("percentOff" BETWEEN 1 AND 100), "periods" INTEGER NOT NULL CHECK ("periods" BETWEEN 1 AND 24),
 "maxUses" INTEGER CHECK ("maxUses" IS NULL OR "maxUses" BETWEEN 1 AND 100000), "used" INTEGER NOT NULL DEFAULT 0 CHECK ("used" >= 0),
 "active" BOOLEAN NOT NULL DEFAULT true, "createdBy" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
-- One row per owner and code, so an owner can never use the same code twice, whatever they applied in between.
CREATE TABLE IF NOT EXISTS "ConsoleDiscountRedemption" (
 "code" TEXT NOT NULL REFERENCES "ConsoleDiscount"("code") ON DELETE CASCADE, "ownerSupabaseId" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY ("code", "ownerSupabaseId")
);
-- What the owner currently has: the percentage at the time they applied the code, and how many payments it still covers.
DO $$
BEGIN
  IF to_regclass('public."ProSubscription"') IS NOT NULL THEN
    ALTER TABLE "ProSubscription" ADD COLUMN IF NOT EXISTS "discountPercent" INTEGER NOT NULL DEFAULT 0 CHECK ("discountPercent" BETWEEN 0 AND 100);
    ALTER TABLE "ProSubscription" ADD COLUMN IF NOT EXISTS "discountPeriodsLeft" INTEGER NOT NULL DEFAULT 0 CHECK ("discountPeriodsLeft" >= 0);
  END IF;
END $$;

-- Request counts for the API rate limits, shared by every server instance. One row per limit and caller address; "resetAt" is
-- when the window ends, in milliseconds since 1970. Old rows are deleted by the server now and then.
CREATE TABLE IF NOT EXISTS "RateLimitWindow" (
 "name" TEXT NOT NULL CHECK (char_length("name") BETWEEN 1 AND 64), "key" TEXT NOT NULL CHECK (char_length("key") BETWEEN 1 AND 64),
 "count" INTEGER NOT NULL DEFAULT 0, "resetAt" BIGINT NOT NULL, PRIMARY KEY ("name", "key")
);
CREATE INDEX IF NOT EXISTS "RateLimitWindow_resetAt_idx" ON "RateLimitWindow"("resetAt");

-- Same lock-down as every other table (see rls-policies.sql): RLS on and forced, no policies, no client grants.
DO $$
DECLARE target text;
BEGIN
  FOREACH target IN ARRAY ARRAY['SupportMessage','ConsoleSetting','ConsoleAnnouncement','ConsoleLead','ConsoleTerritory','ClubLocation','OwnerShare','ConsoleDiscount','ConsoleDiscountRedemption','RateLimitWindow'] LOOP
    IF to_regclass(format('public.%I', target)) IS NULL THEN CONTINUE; END IF;
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', target);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', target);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN EXECUTE format('REVOKE ALL ON public.%I FROM anon', target); END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN EXECUTE format('REVOKE ALL ON public.%I FROM authenticated', target); END IF;
  END LOOP;
END $$;
