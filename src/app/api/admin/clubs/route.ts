import { NextResponse } from 'next/server';
import { errorMessage } from '@/lib/error-message';
import { prisma } from '@/lib/prisma';
import { checkSuperAdmin, superAdminEmail } from '@/lib/adminAuth';
import { crossSiteBlock } from '@/lib/admin-write';
import bcrypt from 'bcryptjs';
import { PASSWORD_MAX, PASSWORD_MIN } from '@/core/password-rule';

export const dynamic = 'force-dynamic';

// GET: List all clubs with details, active tables, users count, and audit-logged status
export async function GET() {
  try {
    const isAuthorized = await checkSuperAdmin();
    if (!isAuthorized) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const clubs = await prisma.club.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        _count: {
          select: {
            users: true,
            tables: true,
            dailySummaries: true,
          }
        },
        users: {
          where: { role: 'owner' },
          select: { name: true, phone: true }
        },
        dailySummaries: {
          select: { totalGames: true }
        }
      }
    });

    // Format for easy dashboard consumption
    const formattedClubs = clubs.map(club => {
      const owner = club.users[0];
      const gamesCount = club.dailySummaries.reduce((sum, s) => sum + s.totalGames, 0);
      return {
        id: club.id,
        name: club.name,
        city: club.city,
        waNumber: club.waNumber,
        waSummaryTime: club.waSummaryTime,
        suspended: club.suspended,
        plan: club.plan,
        createdAt: club.createdAt,
        ownerName: owner?.name || 'Unassigned',
        ownerPhone: owner?.phone || club.waNumber,
        usersCount: club._count.users,
        tablesCount: club._count.tables,
        gamesCount,
      };
    });

    return NextResponse.json({ clubs: formattedClubs });
  } catch (error) {
    console.error('[API Admin Clubs GET Error]:', error);
    return NextResponse.json({ error: errorMessage(error) || 'Internal server error.' }, { status: 500 });
  }
}

// POST: Register / Onboard a new club (Prisma + Supabase Auth)
export async function POST(req: Request) {
  try {
    const isAuthorized = await checkSuperAdmin();
    if (!isAuthorized) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const blocked = crossSiteBlock(req);
    if (blocked) return blocked;
    const { clubName, city, fullName, phone, email, password } = await req.json();
    if (typeof password !== 'string' || password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) {
      return NextResponse.json({ error: `The password must be ${PASSWORD_MIN} to ${PASSWORD_MAX} characters.` }, { status: 400 });
    }
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 });
    }

    if (!clubName || !city || !fullName || !phone || !email || !password) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    // 1. Check if email is already in use in auth.users
    const existing = await prisma.$queryRawUnsafe<{ id: string }[]>(
      `SELECT id FROM auth.users WHERE email = $1 LIMIT 1`,
      email
    );

    if (existing.length > 0) {
      return NextResponse.json({ error: 'This email is already registered.' }, { status: 400 });
    }

    const passwordHash = bcrypt.hashSync(password, 10);
    const userId = crypto.randomUUID();
    const identityId = crypto.randomUUID();

    // 2. Create the club, auth user, profile, tables and log in a single transaction
    const result = await prisma.$transaction(async (tx) => {
      // a. Insert into auth.users (raw query for Supabase Auth bypass)
      await tx.$executeRawUnsafe(`
        INSERT INTO auth.users (
          id, instance_id, aud, role, email, encrypted_password,
          email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
          created_at, updated_at, phone, is_super_admin, 
          confirmation_token, email_change, email_change_token_new,
          email_change_token_current, phone_change_token, 
          reauthentication_token, recovery_token
        ) VALUES (
          $1::uuid,
          '00000000-0000-0000-0000-000000000000'::uuid,
          'authenticated',
          'authenticated',
          $2,
          $3,
          now(),
          '{"provider": "email", "providers": ["email"]}'::jsonb,
          json_build_object(
            'clubName', $4,
            'city', $5,
            'fullName', $6,
            'phone', $7
          )::jsonb,
          now(),
          now(),
          NULL,
          false,
          '', '', '', '', '', '', ''
        )
      `, userId, email, passwordHash, clubName, city, fullName, phone);

      // b. Insert into auth.identities
      await tx.$executeRawUnsafe(`
        INSERT INTO auth.identities (
          id, user_id, provider_id, identity_data, provider, created_at, updated_at
        ) VALUES (
          $1::uuid,
          $2::uuid,
          $3,
          json_build_object('sub', $2, 'email', $3)::jsonb,
          'email',
          now(),
          now()
        )
      `, identityId, userId, email);

      // c. Create Club record
      const club = await tx.club.create({
        data: {
          name: clubName,
          city: city,
          waNumber: phone,
          waSummaryTime: '23:00'
        }
      });

      // d. Seed Tables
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

      // e. Create Owner User record
      await tx.user.create({
        data: {
          clubId: club.id,
          name: fullName,
          phone: phone,
          role: 'owner',
          supabaseId: userId
        }
      });

      // f. Write Audit Log
      await tx.auditLog.create({
        data: {
          actorEmail: superAdminEmail() ?? 'unknown',
          action: 'CREATE_CLUB',
          targetClubId: club.id,
          details: `Onboarded club "${clubName}" in city "${city}". Owner: ${fullName} (${email}).`
        }
      });

      return club;
    });

    return NextResponse.json({ success: true, club: result });
  } catch (error) {
    console.error('[API Admin Clubs POST Error]:', error);
    return NextResponse.json({ error: errorMessage(error) || 'Internal server error during onboarding.' }, { status: 500 });
  }
}
