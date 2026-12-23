import { createSupabaseServerClient } from './supabase-server';
import { prisma } from './prisma';

import { cache } from 'react';

export interface ClubContext {
  clubId: string;
  userId: string;
  userRole: string;
  userName: string;
  /** The Supabase Auth identity behind this user. The owner's Pro plan is looked up by it. */
  supabaseId: string | null;
}

/** The sign-up form's answers, kept on the Supabase user. Any of them can be missing. */
type SignUpMetadata = { clubName?: string; city?: string; phone?: string; fullName?: string };

/**
 * Retrieves the current authenticated club and user context.
 * Identity comes only from a Supabase Auth user verified with the Auth server.
 * Cached per-request using React's cache to isolate between concurrent requests/users.
 */
export const getClubContext = cache(async (): Promise<ClubContext | null> => {
  return resolveClubContext();
});

async function resolveClubContext(): Promise<ClubContext | null> {
  // 1. Verify the caller with Supabase Auth (getUser validates the token server-side)
  const supabase = await createSupabaseServerClient();
  const { data: { user: authUser }, error: authError } = await supabase.auth.getUser();

  if (authError || !authUser) {
    return null;
  }

  const user = await ensureClubUser(authUser);
  if (!user) return null;

  return {
    clubId: user.clubId,
    userId: user.id,
    userRole: user.role,
    userName: user.name,
    supabaseId: user.supabaseId,
  };
}

/**
 * Returns the club User linked to a verified Supabase Auth identity, provisioning the
 * club, two starter tables and the owner record on first sign-in from the sign-up
 * metadata. Callers must have verified the identity with the Auth server (getUser).
 * Shared by the website session and the phone's owner sign-in.
 */
export async function ensureClubUser(authUser: { id: string; user_metadata?: SignUpMetadata }) {
  const session = { user: authUser };

  // Locate the local User linked to this Auth identity
  let user = await prisma.user.findUnique({
    where: { supabaseId: session.user.id }
  });

  if (!user) {
    const meta = session.user.user_metadata;
    const clubName = meta?.clubName;
    if (meta && clubName) {
      try {
        const result = await prisma.$transaction(async (tx) => {
          const club = await tx.club.create({
            data: {
              name: clubName,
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
        // A concurrent first sign-in may have provisioned the club already.
        user = await prisma.user.findUnique({ where: { supabaseId: session.user.id } });
        if (!user) {
          console.error('Error auto-provisioning club/user:', err);
          return null;
        }
      }
    } else {
      return null;
    }
  }

  return user;
}
