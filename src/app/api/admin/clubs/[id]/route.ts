import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { checkSuperAdmin, superAdminEmail } from '@/lib/adminAuth';
import { crossSiteBlock } from '@/lib/admin-write';
import { supabaseAdmin } from '@/lib/supabase-admin';

// PUT: Update club status (suspend, unsuspend, change plan, or details)
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const isAuthorized = await checkSuperAdmin();
    if (!isAuthorized) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const blocked = crossSiteBlock(req);
    if (blocked) return blocked;
    const { id: clubId } = await params;
    const body = await req.json();
    const { name, city, waNumber, suspended, plan } = body;
    const text = (value: unknown, max: number) => value === undefined || (typeof value === 'string' && value.trim().length > 0 && value.length <= max);
    if (!text(name, 100) || !text(city, 100) || !(waNumber === undefined || (typeof waNumber === 'string' && waNumber.length <= 30))
      || !(suspended === undefined || typeof suspended === 'boolean') || !(plan === undefined || ['free', 'pro_monthly', 'pro_yearly'].includes(plan))) {
      return NextResponse.json({ error: 'One of the values is not valid.' }, { status: 400 });
    }

    const currentClub = await prisma.club.findUnique({
      where: { id: clubId }
    });

    if (!currentClub) {
      return NextResponse.json({ error: 'Club not found' }, { status: 404 });
    }

    const updatedClub = await prisma.$transaction(async (tx) => {
      const club = await tx.club.update({
        where: { id: clubId },
        data: {
          name: name !== undefined ? name : undefined,
          city: city !== undefined ? city : undefined,
          waNumber: waNumber !== undefined ? waNumber : undefined,
          suspended: suspended !== undefined ? suspended : undefined,
          plan: plan !== undefined ? plan : undefined,
        }
      });

      // Formulate detailed audit log message
      let auditMessage = `Updated club "${club.name}". Changes: `;
      const changes = [];
      if (suspended !== undefined && currentClub.suspended !== suspended) {
        changes.push(suspended ? 'SUSPENDED' : 'REACTIVATED');
      }
      if (plan !== undefined && currentClub.plan !== plan) {
        changes.push(`plan changed to "${plan}"`);
      }
      if (name !== undefined && currentClub.name !== name) {
        changes.push(`name to "${name}"`);
      }
      if (city !== undefined && currentClub.city !== city) {
        changes.push(`city to "${city}"`);
      }
      if (waNumber !== undefined && currentClub.waNumber !== waNumber) {
        changes.push(`waNumber to "${waNumber}"`);
      }

      auditMessage += changes.length > 0 ? changes.join(', ') : 'no state changes';

      await tx.auditLog.create({
        data: {
          actorEmail: superAdminEmail() ?? 'super-admin',
          action: suspended !== undefined && currentClub.suspended !== suspended
            ? (suspended ? 'SUSPEND_CLUB' : 'UNSUSPEND_CLUB')
            : 'UPDATE_CLUB',
          targetClubId: clubId,
          details: auditMessage
        }
      });

      return club;
    });

    return NextResponse.json({ success: true, club: updatedClub });
  } catch (error) {
    console.error('[API Admin Club PUT Error]:', error);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}

// DELETE: Completely wipe a club and all its associations from the database
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const isAuthorized = await checkSuperAdmin();
    if (!isAuthorized) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const blocked = crossSiteBlock(req);
    if (blocked) return blocked;
    const { id: clubId } = await params;
    const club = await prisma.club.findUnique({
      where: { id: clubId },
      include: { users: true }
    });

    if (!club) {
      return NextResponse.json({ error: 'Club not found' }, { status: 404 });
    }

    // Capture auth user IDs to delete from auth.users
    const supabaseUserIds = club.users
      .map(u => u.supabaseId)
      .filter((id): id is string => !!id);

    // 1. Delete dependent transactional records
    // Delete game logs first
    await prisma.$executeRawUnsafe(`DELETE FROM "GameLog" WHERE "tableId" IN (SELECT id FROM "Table" WHERE "clubId" = $1)`, clubId);
    await prisma.$executeRawUnsafe(`DELETE FROM "GameLog" WHERE "loggedById" IN (SELECT id FROM "User" WHERE "clubId" = $1)`, clubId);

    // Delete sessions next
    await prisma.$executeRawUnsafe(`DELETE FROM "Session" WHERE "tableId" IN (SELECT id FROM "Table" WHERE "clubId" = $1)`, clubId);
    await prisma.$executeRawUnsafe(`DELETE FROM "Session" WHERE "startedById" IN (SELECT id FROM "User" WHERE "clubId" = $1)`, clubId);

    // Delete tables
    await prisma.table.deleteMany({ where: { clubId } });

    // Delete user sessions
    await prisma.$executeRawUnsafe(`DELETE FROM "Session" WHERE "startedById" IN (SELECT id FROM "User" WHERE "clubId" = $1)`, clubId);

    // Delete users from Prisma public schema
    await prisma.user.deleteMany({ where: { clubId } });

    // Delete other direct club associations
    await prisma.dailySummary.deleteMany({ where: { clubId } });
    await prisma.whatsAppLog.deleteMany({ where: { clubId } });
    await prisma.supportTicket.deleteMany({ where: { clubId } });
    await prisma.auditLog.deleteMany({ where: { targetClubId: clubId } });

    // 2. Delete Club record
    await prisma.club.delete({ where: { id: clubId } });

    // 3. Delete the sign-in accounts: through the Supabase admin API when the service key is set, otherwise directly.
    const admin = supabaseAdmin();
    for (const uid of supabaseUserIds) {
      if (admin) {
        const { error } = await admin.auth.admin.deleteUser(uid);
        if (error && error.status !== 404) throw error;
      } else {
        await prisma.$executeRawUnsafe(`DELETE FROM auth.identities WHERE user_id = $1::uuid`, uid);
        await prisma.$executeRawUnsafe(`DELETE FROM auth.users WHERE id = $1::uuid`, uid);
      }
    }

    // 4. Create an orphaned audit log to record this deletion
    await prisma.auditLog.create({
      data: {
        actorEmail: superAdminEmail() ?? 'super-admin',
        action: 'DELETE_CLUB',
        details: `Completely deleted club "${club.name}" in city "${club.city}" and all its users/tables.`
      }
    });

    return NextResponse.json({ success: true, message: 'Club completely deleted.' });
  } catch (error) {
    console.error('[API Admin Club DELETE Error]:', error);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}
