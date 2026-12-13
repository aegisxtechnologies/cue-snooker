-- Additive DEVELOPMENT setup: the website's own tables (Club, User, Table, ...) for the local
-- sync database, so phone owner sign-in can provision and link a website club offline from
-- production. Generated from prisma/schema.prisma (prisma migrate diff --from-empty) and made
-- idempotent. Never drops or alters existing data. Production already has these tables.
CREATE TABLE IF NOT EXISTS "Club" (
  "id" TEXT NOT NULL, "name" TEXT NOT NULL, "city" TEXT NOT NULL, "waNumber" TEXT NOT NULL,
  "waSummaryTime" TEXT NOT NULL DEFAULT '23:00', "suspended" BOOLEAN NOT NULL DEFAULT false,
  "plan" TEXT NOT NULL DEFAULT 'free', "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Club_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "User" (
  "id" TEXT NOT NULL, "clubId" TEXT NOT NULL, "name" TEXT NOT NULL, "phone" TEXT NOT NULL,
  "role" TEXT NOT NULL DEFAULT 'employee', "supabaseId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "Table" (
  "id" TEXT NOT NULL, "clubId" TEXT NOT NULL, "name" TEXT NOT NULL, "isActive" BOOLEAN NOT NULL DEFAULT true,
  "rates" JSONB NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Table_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "Session" (
  "id" TEXT NOT NULL, "tableId" TEXT NOT NULL, "startedById" TEXT NOT NULL,
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "endedAt" TIMESTAMP(3),
  "gameType" TEXT NOT NULL, "state" TEXT NOT NULL DEFAULT 'running',
  CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "GameLog" (
  "id" TEXT NOT NULL, "sessionId" TEXT NOT NULL, "tableId" TEXT NOT NULL, "loggedById" TEXT NOT NULL,
  "gameType" TEXT NOT NULL, "gamesCount" INTEGER NOT NULL, "cashAmount" INTEGER NOT NULL,
  "loggedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "GameLog_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "DailySummary" (
  "id" TEXT NOT NULL, "clubId" TEXT NOT NULL, "summaryDate" TIMESTAMP(3) NOT NULL,
  "totalGames" INTEGER NOT NULL DEFAULT 0, "totalCash" INTEGER NOT NULL DEFAULT 0, "peakHour" INTEGER,
  "waSent" BOOLEAN NOT NULL DEFAULT false, "waSentAt" TIMESTAMP(3),
  CONSTRAINT "DailySummary_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "WhatsAppLog" (
  "id" TEXT NOT NULL, "clubId" TEXT NOT NULL, "messageType" TEXT NOT NULL, "content" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending', "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "cost" DOUBLE PRECISION,
  CONSTRAINT "WhatsAppLog_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "SupportTicket" (
  "id" TEXT NOT NULL, "clubId" TEXT NOT NULL, "subject" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'open',
  "notes" TEXT NOT NULL DEFAULT '', "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "resolvedAt" TIMESTAMP(3),
  CONSTRAINT "SupportTicket_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "AuditLog" (
  "id" TEXT NOT NULL, "actorEmail" TEXT NOT NULL, "action" TEXT NOT NULL, "targetClubId" TEXT,
  "details" TEXT NOT NULL DEFAULT '', "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "User_supabaseId_key" ON "User"("supabaseId");
CREATE INDEX IF NOT EXISTS "User_clubId_idx" ON "User"("clubId");
CREATE INDEX IF NOT EXISTS "Table_clubId_isActive_idx" ON "Table"("clubId", "isActive");
CREATE INDEX IF NOT EXISTS "Session_tableId_state_idx" ON "Session"("tableId", "state");
CREATE INDEX IF NOT EXISTS "Session_state_idx" ON "Session"("state");
CREATE INDEX IF NOT EXISTS "GameLog_tableId_loggedAt_idx" ON "GameLog"("tableId", "loggedAt");
CREATE INDEX IF NOT EXISTS "GameLog_loggedAt_idx" ON "GameLog"("loggedAt");
CREATE INDEX IF NOT EXISTS "DailySummary_clubId_summaryDate_idx" ON "DailySummary"("clubId", "summaryDate");
CREATE INDEX IF NOT EXISTS "WhatsAppLog_clubId_sentAt_idx" ON "WhatsAppLog"("clubId", "sentAt");
CREATE INDEX IF NOT EXISTS "WhatsAppLog_status_idx" ON "WhatsAppLog"("status");
CREATE INDEX IF NOT EXISTS "SupportTicket_clubId_idx" ON "SupportTicket"("clubId");
CREATE INDEX IF NOT EXISTS "SupportTicket_status_idx" ON "SupportTicket"("status");
CREATE INDEX IF NOT EXISTS "AuditLog_targetClubId_idx" ON "AuditLog"("targetClubId");
CREATE INDEX IF NOT EXISTS "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");
DO $$
DECLARE fk RECORD;
BEGIN
  FOR fk IN SELECT * FROM (VALUES
    ('User_clubId_fkey', 'ALTER TABLE "User" ADD CONSTRAINT "User_clubId_fkey" FOREIGN KEY ("clubId") REFERENCES "Club"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
    ('Table_clubId_fkey', 'ALTER TABLE "Table" ADD CONSTRAINT "Table_clubId_fkey" FOREIGN KEY ("clubId") REFERENCES "Club"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
    ('Session_tableId_fkey', 'ALTER TABLE "Session" ADD CONSTRAINT "Session_tableId_fkey" FOREIGN KEY ("tableId") REFERENCES "Table"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
    ('Session_startedById_fkey', 'ALTER TABLE "Session" ADD CONSTRAINT "Session_startedById_fkey" FOREIGN KEY ("startedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
    ('GameLog_sessionId_fkey', 'ALTER TABLE "GameLog" ADD CONSTRAINT "GameLog_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "Session"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
    ('GameLog_tableId_fkey', 'ALTER TABLE "GameLog" ADD CONSTRAINT "GameLog_tableId_fkey" FOREIGN KEY ("tableId") REFERENCES "Table"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
    ('GameLog_loggedById_fkey', 'ALTER TABLE "GameLog" ADD CONSTRAINT "GameLog_loggedById_fkey" FOREIGN KEY ("loggedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
    ('DailySummary_clubId_fkey', 'ALTER TABLE "DailySummary" ADD CONSTRAINT "DailySummary_clubId_fkey" FOREIGN KEY ("clubId") REFERENCES "Club"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
    ('WhatsAppLog_clubId_fkey', 'ALTER TABLE "WhatsAppLog" ADD CONSTRAINT "WhatsAppLog_clubId_fkey" FOREIGN KEY ("clubId") REFERENCES "Club"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
    ('SupportTicket_clubId_fkey', 'ALTER TABLE "SupportTicket" ADD CONSTRAINT "SupportTicket_clubId_fkey" FOREIGN KEY ("clubId") REFERENCES "Club"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
    ('AuditLog_targetClubId_fkey', 'ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_targetClubId_fkey" FOREIGN KEY ("targetClubId") REFERENCES "Club"("id") ON DELETE SET NULL ON UPDATE CASCADE')
  ) AS t(name, ddl) LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = fk.name) THEN EXECUTE fk.ddl; END IF;
  END LOOP;
END $$;
