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

// In-memory cache for the current request cycle.
// Next.js route handlers run in isolated request contexts,
// but multiple calls to getClubContext() within the same
// module evaluation (e.g. a combined endpoint) will reuse this.
let cachedContext: ClubContext | null | undefined = undefined;
let cacheTimestamp = 0;

/**
 * Retrieves the current authenticated club and user context.
 * Supports both local mockup bypass cookies and real Supabase Auth sessions.
 * Results are cached to avoid redundant DB roundtrips (10 mins for mock session, 2s for real auth).
 */
export async function getClubContext(): Promise<ClubContext | null> {
  const now = Date.now();
  if (cachedContext !== undefined) {
    const cacheLimit = cachedContext?.isMock ? 600000 : 2000;
    if ((now - cacheTimestamp) < cacheLimit) {
      return cachedContext;
    }
  }

  const result = await resolveClubContext();
  cachedContext = result;
  cacheTimestamp = now;
  return result;
}

async function resolveClubContext(): Promise<ClubContext | null> {
  const cookieStore = cookies();
  
  // 1. Check for mockup cookie bypass — single query instead of two
  const mockSession = cookieStore.get('cuecloud-mock-session');
  if (mockSession?.value === 'true') {
    // Find the first user and include their club in one query
    const owner = await prisma.user.findFirst({
      include: { club: true }
    });
    if (!owner) {
      return null;
    }
    return {
      clubId: owner.clubId,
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
