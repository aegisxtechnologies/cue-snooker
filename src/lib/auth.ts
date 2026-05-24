import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs';
import { cookies } from 'next/headers';
import { prisma } from './prisma';

export interface ClubContext {
  clubId: string;
  userId: string;
  userRole: string;
  userName: string;
  isMock: boolean;
}

/**
 * Retrieves the current authenticated club and user context.
 * Supports both local mockup bypass cookies and real Supabase Auth sessions.
 */
export async function getClubContext(): Promise<ClubContext | null> {
  const cookieStore = cookies();
  
  // 1. Check for mockup cookie bypass
  const mockSession = cookieStore.get('cuecloud-mock-session');
  if (mockSession?.value === 'true') {
    const club = await prisma.club.findFirst();
    if (!club) {
      return null;
    }
    const owner = await prisma.user.findFirst({
      where: { clubId: club.id }
    });
    if (!owner) {
      return null;
    }
    return {
      clubId: club.id,
      userId: owner.id,
      userRole: owner.role,
      userName: owner.name,
      isMock: true,
    };
  }

  // 2. Fall back to active Supabase Auth session
  const supabase = createRouteHandlerClient({ cookies: () => cookieStore });
  const { data: { session } } = await supabase.auth.getSession();
  
  if (!session?.user) {
    return null;
  }

  // 3. Locate User matching session ID
  let user = await prisma.user.findUnique({
    where: { supabaseId: session.user.id }
  });

  // If not found by ID, but user is Ahmed Khan (seeded email), link them!
  if (!user && session.user.email === 'ahmed@gmail.com') {
    const seededOwner = await prisma.user.findFirst({
      where: { name: 'Ahmed Khan' }
    });
    if (seededOwner) {
      user = await prisma.user.update({
        where: { id: seededOwner.id },
        data: { supabaseId: session.user.id }
      });
    }
  }

  if (!user) {
    return null;
  }

  return {
    clubId: user.clubId,
    userId: user.id,
    userRole: user.role,
    userName: user.name,
    isMock: false,
  };
}
