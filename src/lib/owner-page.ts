import { redirect } from 'next/navigation';
import { getClubContext } from './auth';
import { prisma } from './prisma';
import { webClub } from './web-club';

/**
 * For the owner-only Pro pages: anyone signed out goes to sign in, and staff go back to Settings.
 * `clubName` is the club the pages show (an extra club picked on the Clubs page, or the main club); `mainClubName` is always the
 * account's main club, which billing is under.
 */
export async function requireOwnerPage() {
  const context = await getClubContext();
  if (!context) redirect('/login');
  if (context.userRole !== 'owner' || !context.supabaseId) redirect('/settings');
  const club = await prisma.club.findUnique({ where: { id: context.clubId }, select: { name: true } });
  const web = await webClub(context).catch(() => ({ mode: 'legacy' as const }));
  const mainClubName = club?.name ?? 'your club';
  const extra = web.mode === 'synced' ? web.extra : undefined;
  return { ...context, supabaseId: context.supabaseId, web, mainClubName, clubName: extra?.name ?? mainClubName };
}
