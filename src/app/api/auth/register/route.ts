import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import bcrypt from 'bcryptjs';

export async function POST(req: Request) {
  try {
    const { clubName, city, fullName, phone, email, password } = await req.json();

    if (!clubName || !city || !fullName || !phone || !email || !password) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    // 1. Check if user already exists in auth.users
    const existing = await prisma.$queryRawUnsafe<any[]>(
      `SELECT id FROM auth.users WHERE email = $1 LIMIT 1`,
      email
    );

    if (existing.length > 0) {
      return NextResponse.json({ error: 'This email is already registered.' }, { status: 400 });
    }

    // 2. Hash the password to match Supabase/GoTrue bcrypt standard ($2a$10$)
    const passwordHash = bcrypt.hashSync(password, 10);

    const userId = crypto.randomUUID();
    const identityId = crypto.randomUUID();

    // 3. Create auth user, club, user, and tables inside a single transaction
    await prisma.$transaction(async (tx) => {
      // a. Insert into auth.users (raw query since it is outside the public schema)
      // Set the standard GoTrue phone column to NULL to avoid unique constraint conflicts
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
          NULL, -- Set to NULL to allow the same phone number to be used across multiple clubs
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

      // c. Create the Prisma Club record
      const club = await tx.club.create({
        data: {
          name: clubName,
          city: city,
          waNumber: phone,
          waSummaryTime: '23:00'
        }
      });

      // d. Seed Table 1 & Table 2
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

      // e. Create the Prisma User record linked to the Supabase Auth ID
      await tx.user.create({
        data: {
          clubId: club.id,
          name: fullName,
          phone: phone,
          role: 'owner',
          supabaseId: userId
        }
      });
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('[API Register Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal server error during registration.' }, { status: 500 });
  }
}
