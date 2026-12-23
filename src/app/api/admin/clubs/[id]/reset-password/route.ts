import { NextResponse } from 'next/server';
import { errorMessage } from '@/lib/error-message';
import { prisma } from '@/lib/prisma';
import { checkSuperAdmin, superAdminEmail } from '@/lib/adminAuth';
import { crossSiteBlock } from '@/lib/admin-write';
import bcrypt from 'bcryptjs';
import { PASSWORD_MAX, PASSWORD_MIN } from '@/core/password-rule';

// POST: Reset password of the club's owner user
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const isAuthorized = await checkSuperAdmin();
    if (!isAuthorized) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const blocked = crossSiteBlock(req);
    if (blocked) return blocked;
    const { id: clubId } = await params;
    const { password } = await req.json();

    if (typeof password !== 'string' || password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) {
      return NextResponse.json({ error: `Password must be ${PASSWORD_MIN} to ${PASSWORD_MAX} characters long.` }, { status: 400 });
    }

    // 1. Locate the owner user of this club
    const owner = await prisma.user.findFirst({
      where: {
        clubId,
        role: 'owner'
      }
    });

    if (!owner || !owner.supabaseId) {
      return NextResponse.json({ error: 'Club owner user not found or has no active auth account.' }, { status: 404 });
    }

    const passwordHash = bcrypt.hashSync(password, 10);

    // 2. Perform the update directly on Supabase auth.users
    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`
        UPDATE auth.users 
        SET encrypted_password = $1,
            updated_at = now()
        WHERE id = $2::uuid
      `, passwordHash, owner.supabaseId);

      // Write audit log
      await tx.auditLog.create({
        data: {
          actorEmail: superAdminEmail() ?? 'super-admin',
          action: 'RESET_PASSWORD',
          targetClubId: clubId,
          details: `Reset password for club owner "${owner.name}" (${owner.phone}).`
        }
      });
    });

    return NextResponse.json({ success: true, message: 'Password reset successfully.' });
  } catch (error) {
    console.error('[API Admin Club Reset Password Error]:', error);
    return NextResponse.json({ error: errorMessage(error) || 'Internal server error.' }, { status: 500 });
  }
}
