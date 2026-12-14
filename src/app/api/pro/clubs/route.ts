import { createClub, listClubs } from '@/core/pro-clubs';
import { clubDeps, verifiedOwner } from '@/lib/pro-auth';
import { proError, proJson, proOptions, readJson } from '@/lib/pro-http';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// The owner's clubs. Pro only: Free and paused owners get 402 PRO_REQUIRED, and a new club past the plan limit gets 402 LIMIT_REACHED.
export const OPTIONS = proOptions;
export async function GET(request: Request) {
  try {
    const user = await verifiedOwner(request);
    return proJson({ clubs: await listClubs(clubDeps(), user.id) });
  } catch (error) { return proError(error); }
}
export async function POST(request: Request) {
  try {
    const user = await verifiedOwner(request);
    return proJson({ club: await createClub(clubDeps(), user.id, await readJson(request)) }, 201);
  } catch (error) { return proError(error); }
}
