import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { checkSuperAdmin, superAdminEmail } from '@/lib/adminAuth';
import { crossSiteBlock } from '@/lib/admin-write';
import bcrypt from 'bcryptjs';
import { PASSWORD_MAX, PASSWORD_MIN } from '@/core/password-rule';
import { adminAuthProblem, supabaseAdmin } from '@/lib/supabase-admin';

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

    // 2. Set the password through the Supabase admin API when the service key is set, otherwise directly in auth.users.
    const admin = supabaseAdmin();
    if (admin) {
      const { error } = await admin.auth.admin.updateUserById(owner.supabaseId, { password });
      const problem = adminAuthProblem(error);
      if (problem) return NextResponse.json({ error: problem }, { status: 400 });
      if (error) throw error;
    }

    await prisma.$transaction(async (tx) => {
      if (!admin) {
        await tx.$executeRawUnsafe(`
          UPDATE auth.users
          SET encrypted_password = $1,
              updated_at = now()
          WHERE id = $2::uuid
        `, bcrypt.hashSync(password, 10), owner.supabaseId);
      }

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
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}
