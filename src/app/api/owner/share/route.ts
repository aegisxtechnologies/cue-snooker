import { validateShare } from '@/core/owner-share';
import { canonicalCity } from '@/core/admin-areas';
import { verifiedOwner } from '@/lib/pro-auth';
import { proError, proJson, proOptions, readJson } from '@/lib/pro-http';
import { prisma } from '@/lib/prisma';
import { enforceRateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// A Free owner's choice to share their city, area and basic usage with CueCloud. Off unless the owner turned it on after signing in:
// the request carries a short-lived sign-in token, so nothing can be shared without the owner typing their password.
// Turning it off deletes everything that was shared.
export const OPTIONS = proOptions;
export async function PUT(request: Request) {
  try {
    await enforceRateLimit(request, 'owner-share', 20, 10 * 60_000);
    const user = await verifiedOwner(request);
    const input = validateShare(await readJson(request));
    if (!input.share) {
      await prisma.ownerShare.deleteMany({ where: { ownerSupabaseId: user.id } });
      return proJson({ shared: false });
    }
    const data = { shareUsage: true, clubName: input.clubName, city: canonicalCity(input.city), area: input.area, tables: input.tables, billsPerDay: input.billsPerDay, appVersion: input.appVersion, updatedAt: new Date() };
    await prisma.ownerShare.upsert({ where: { ownerSupabaseId: user.id }, create: { ownerSupabaseId: user.id, ...data }, update: data });
    return proJson({ shared: true });
  } catch (error) { return proError(error); }
}
