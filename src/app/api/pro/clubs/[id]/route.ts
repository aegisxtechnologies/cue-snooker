import { updateClub } from '@/core/pro-clubs';
import { clubDeps, verifiedOwner } from '@/lib/pro-auth';
import { proError, proJson, proOptions, readJson } from '@/lib/pro-http';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Rename, change the address, archive or restore. There is no DELETE: a club is never removed.
export const OPTIONS = proOptions;
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await verifiedOwner(request);
    const { id } = await context.params;
    return proJson({ club: await updateClub(clubDeps(), user.id, id, await readJson(request)) });
  } catch (error) { return proError(error); }
}
