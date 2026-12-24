import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { ProError } from '@/core/entitlements';
import { errorMessage } from '@/lib/error-message';
import { enforceRateLimit } from '@/lib/rate-limit';
import { createSupabaseServerClient } from '@/lib/supabase-server';
import { prisma } from '@/lib/prisma';
import { getClubContext } from '@/lib/auth';
import { syncedClubData, syncedResetRefused, whenSynced } from '@/lib/web-club-api';

/**
 * GET /api/club/data
 * 
 * Combined endpoint returning tables + all game logs for the club.
 * Used by Dashboard, Log, and Reports pages.
 * Game logs include table name for display purposes.
 */
export async function GET() {
  const context = await getClubContext();
  if (!context) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const synced = await whenSynced(context, syncedClubData);
  if (synced) return synced;

  const [tables, logs] = await Promise.all([
    prisma.table.findMany({
      where: { clubId: context.clubId, isActive: true },
      orderBy: { name: 'asc' }
    }),
    prisma.gameLog.findMany({
      where: {
        table: { clubId: context.clubId }
      },
      include: { table: { select: { name: true } } },
      orderBy: { loggedAt: 'desc' }
    })
  ]);

  // Transform logs to include tableName at top level for easy UI consumption
  const transformedLogs = logs.map(l => ({
    id: l.id,
    tableId: l.tableId,
    tableName: l.table.name,
    gameType: l.gameType,
    gamesCount: l.gamesCount,
    cashAmount: l.cashAmount,
    timestamp: l.loggedAt.toISOString(),
  }));

  return NextResponse.json({ tables, logs: transformedLogs });
}

/**
 * DELETE /api/club/data — Reset all logs, sessions, and daily summaries for the club.
 * The owner must send their own account password in the body ({ password }); it is checked with Supabase Auth,
 * so a stolen or left-open session alone cannot wipe the history.
 */
export async function DELETE(req: Request) {
  const context = await getClubContext();
  if (!context) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // This erases the club's entire trading history. Only an owner may do it;
  // previously any signed-in member of the club could.
  if (context.userRole !== 'owner') {
    return NextResponse.json(
      { error: 'Only the club owner can reset club data' },
      { status: 403 }
    );
  }

  // The history is shared with the owner's phones and the owner console, so the website cannot wipe it.
  const synced = await whenSynced(context, async () => syncedResetRefused());
  if (synced) return synced;

  try { enforceRateLimit(req, 'club-erase', 5, 10 * 60_000); }
  catch (error) {
    if (error instanceof ProError) return NextResponse.json({ error: error.message }, { status: error.status });
    throw error;
  }
  const body = await req.json().catch(() => null);
  const password = typeof body?.password === 'string' ? body.password : '';
  if (!password) return NextResponse.json({ error: 'Enter your owner password to confirm.' }, { status: 400 });
  const { data: { user: authUser } } = await (await createSupabaseServerClient()).auth.getUser();
  if (!authUser?.email) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  // A separate client that keeps no session, so checking the password never changes the caller's sign-in.
  const checker = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error: passwordError } = await checker.auth.signInWithPassword({ email: authUser.email, password });
  if (passwordError) return NextResponse.json({ error: 'Incorrect password. Please try again.' }, { status: 403 });

  try {
    await prisma.$transaction(async (tx) => {
      // 1. Delete all game logs for this club
      await tx.gameLog.deleteMany({
        where: {
          table: { clubId: context.clubId }
        }
      });

      // 2. Delete all sessions for this club
      await tx.session.deleteMany({
        where: {
          table: { clubId: context.clubId }
        }
      });

      // 3. Delete all daily summaries for this club
      await tx.dailySummary.deleteMany({
        where: { clubId: context.clubId }
      });
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[DELETE /api/club/data] Error:', error);
    return NextResponse.json({ error: errorMessage(error) }, { status: 500 });
  }
}
