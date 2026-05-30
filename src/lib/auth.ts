import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs';
import { cookies } from 'next/headers';
import { prisma } from './prisma';

import { cache } from 'react';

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
 * Cached per-request using React's cache to isolate between concurrent requests/users.
 */
export const getClubContext = cache(async (): Promise<ClubContext | null> => {
  return resolveClubContext();
});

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
    const meta = session.user.user_metadata;
    if (meta && meta.clubName) {
      try {
        const result = await prisma.$transaction(async (tx) => {
          const club = await tx.club.create({
            data: {
              name: meta.clubName,
              city: meta.city || 'Rawalpindi',
              waNumber: meta.phone || '',
              waSummaryTime: '23:00'
            }
          });

          // Seed a couple of default tables to make the live board look ready
          await tx.table.create({
            data: {
              clubId: club.id,
              name: 'Table 1',
              rates: { '6 Ball': 100, '10 Ball': 140, 'Full Frame': 250, 'Century': 450 },
              isActive: true,
            }
          });

          await tx.table.create({
            data: {
              clubId: club.id,
              name: 'Table 2',
              rates: { '6 Ball': 100, '10 Ball': 140, 'Full Frame': 250, 'Century': 450 },
              isActive: true,
            }
          });

          const createdUser = await tx.user.create({
            data: {
              clubId: club.id,
              name: meta.fullName || 'Owner',
              phone: meta.phone || '',
              role: 'owner',
              supabaseId: session.user.id
            }
          });

          return { club, user: createdUser };
        });

        user = result.user;
      } catch (err) {
        console.error('Error auto-provisioning club/user:', err);
        return null;
      }
    } else {
      return null;
    }
  }

  return {
    clubId: user.clubId,
    userId: user.id,
    userRole: user.role,
    userName: user.name,
    isMock: false,
  };
}
