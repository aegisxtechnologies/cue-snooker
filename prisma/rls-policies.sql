-- Row-level security for the Cue club schema.
--
-- WHY THIS SHAPE
--
-- The application reads and writes every table through Prisma, over a direct
-- PostgreSQL connection as the database owner. It never uses PostgREST
-- (supabase.from(...)); the Supabase client is used only for Auth. Tenant
-- isolation on that path is enforced in getClubContext() plus a clubId filter
-- on every query.
--
-- That leaves one uncontrolled door: the publishable key reaches PostgREST at
-- /rest/v1/<Table> as the `anon` or `authenticated` role. Nothing in the product
-- needs that door, so this script closes it completely: RLS on, no policies, and
-- the table grants revoked. "RLS enabled with no policy" denies every row to
-- those roles. The owner role Prisma connects as bypasses RLS, so the app is
-- unaffected.
--
-- If a future feature does need direct PostgREST access, do not weaken this
-- file wholesale. Add a narrowly scoped policy for that one table, matching
-- auth.uid() against "User".supabaseId, and add a test for it.
--
-- APPLIED 13 December 2026 via the Supabase dashboard SQL editor, which needs no
-- database password. Nine tables were present and were all protected; the six
-- DeviceSync* tables do not exist in Supabase (they live in the local
-- development Postgres) and were skipped. RLS was already enabled beforehand;
-- this script added FORCE and revoked the anon/authenticated grants.
--
-- APPLY (dashboard SQL editor, or psql with DIRECT_URL):
--   psql "$DIRECT_URL" -f prisma/rls-policies.sql
-- Re-running is safe.
--
-- VERIFY afterwards:
--   node scripts/test-supabase-auth.cjs
-- The REST probes must report 0 rows, and `select` must be refused.

BEGIN;

DO $$
DECLARE
  target text;
  tables text[] := ARRAY[
    'Club',
    'User',
    'Table',
    'Session',
    'GameLog',
    'DailySummary',
    'WhatsAppLog',
    'SupportTicket',
    'AuditLog',
    'DeviceSyncClub',
    'DeviceSyncDevice',
    'DeviceSyncReceipt',
    'DeviceSyncStaff',
    'DeviceSyncStaffSession',
    'DeviceSyncShift',
    'ProCloudBackup',
    'ProSummarySetting',
    'ProSummaryDelivery',
    'DeviceSyncAccessAudit',
    'ProPlan',
    'ProSubscription',
    'ProPayment',
    'ProClub',
    'PlatformSwitch',
    'PaymentMethodSetting',
    'ProPaymentCode'
  ];
BEGIN
  FOREACH target IN ARRAY tables LOOP
    IF to_regclass(format('public.%I', target)) IS NULL THEN
      RAISE NOTICE 'skipping %, not present in this database', target;
      CONTINUE;
    END IF;

    -- Deny every row to anon and authenticated: RLS on with no policy attached.
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', target);

    -- FORCE applies RLS to the table owner too, so a future non-superuser
    -- application role cannot quietly sidestep it.
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', target);

    -- Second layer: remove the PostgREST grants Supabase adds by default, so the
    -- tables are refused before the row filter is even consulted.
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', target);
  END LOOP;
END
$$;

-- Stop new tables from being exposed automatically.
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;

COMMIT;

-- Report what is now protected. Every listed table should show rowsecurity = true.
SELECT
  c.relname  AS table_name,
  c.relrowsecurity  AS rls_enabled,
  c.relforcerowsecurity AS rls_forced,
  (SELECT count(*) FROM pg_policies p
    WHERE p.schemaname = 'public' AND p.tablename = c.relname) AS policy_count
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind = 'r'
ORDER BY c.relname;
