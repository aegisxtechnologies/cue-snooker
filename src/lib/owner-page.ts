import { redirect } from 'next/navigation';
import { getClubContext } from './auth';
import { prisma } from './prisma';

/** For the owner-only Pro pages: anyone signed out goes to sign in, and staff go back to Settings. */
export async function requireOwnerPage() {
  const context = await getClubContext();
  if (!context) redirect('/login');
  if (context.userRole !== 'owner' || !context.supabaseId) redirect('/settings');
  const club = await prisma.club.findUnique({ where: { id: context.clubId }, select: { name: true } });
  return { ...context, supabaseId: context.supabaseId, clubName: club?.name ?? 'your club' };
}
