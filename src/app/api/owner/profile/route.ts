import { revalidatePath } from 'next/cache';
import { ProError } from '@/core/entitlements';
import { applyClubProfile, checkProfile, isProblem } from '@/lib/club-profile';
import { cloudError } from '@/lib/pro-cloud-access';
import { verifiedOwner } from '@/lib/pro-auth';
import { proJson, proOptions, readJson } from '@/lib/pro-http';
import { prisma } from '@/lib/prisma';
import { enforceRateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const OPTIONS = proOptions;

/**
 * Changes the club's name and city from the website: `{ name, city }`. This is the owner's main club; an extra club is edited on the
 * Clubs page. It works for a club that only lives on the website as well as one shared with the phones.
 */
export async function PATCH(request: Request) {
  try {
    await enforceRateLimit(request, 'owner-profile-write', 20, 10 * 60_000);
    const user = await verifiedOwner(request);
    const profile = checkProfile(await readJson(request, 2048));
    if (isProblem(profile)) throw new ProError(400, profile.code, profile.message);
    const member = await prisma.user.findUnique({ where: { supabaseId: user.id }, select: { role: true, clubId: true, club: { select: { suspended: true } } } });
    if (!member || member.role !== 'owner' || member.club.suspended) throw new ProError(403, 'OWNER_REQUIRED', 'Only the club owner can do this.');
    await prisma.$transaction(async tx => {
      const synced = await tx.deviceSyncClub.findUnique({ where: { websiteClubId: member.clubId }, select: { id: true } });
      const staff = synced ? await tx.deviceSyncStaff.findFirst({ where: { clubId: synced.id, supabaseId: user.id, role: 'owner', disabled: false }, select: { id: true } }) : null;
      await applyClubProfile(tx, { syncClubId: synced?.id ?? null, websiteClubId: member.clubId, proClubId: null }, profile, staff?.id ?? null, null);
    });
    // Cache busting is a convenience: the change is already saved, so a failure here must not look like a failed save.
    try { revalidatePath('/settings'); revalidatePath('/dashboard'); } catch { /* the next page load shows the new name anyway */ }
    return proJson(profile);
  } catch (error) { return cloudError(error); }
}
