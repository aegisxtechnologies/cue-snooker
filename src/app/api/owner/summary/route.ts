import { accessAudit } from '@/lib/access-audit';
import { cloudClubOwner, cloudError } from '@/lib/pro-cloud-access';
import { proJson, proOptions, readJson } from '@/lib/pro-http';
import { saveSummary, summarySettings } from '@/lib/pro-summary';
import { withWebOwnerClub } from '@/lib/owner-web-club';
import { enforceRateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const OPTIONS = proOptions;

/** The nightly WhatsApp summary settings, from the website. Same rules as the phone's WhatsApp summary screen. */
export async function GET(request: Request) {
  try {
    await enforceRateLimit(request, 'owner-summary-read', 60, 10 * 60_000);
    return proJson(await withWebOwnerClub(request, async ({ tx, club }) => {
      await cloudClubOwner(tx, club, 'summary');
      return { settings: await summarySettings(tx, club.id) };
    }));
  } catch (error) { return cloudError(error); }
}

export async function PUT(request: Request) {
  try {
    await enforceRateLimit(request, 'owner-summary-write', 20, 10 * 60_000);
    const input = await readJson(request, 8192);
    return proJson(await withWebOwnerClub(request, async ({ tx, club, owner }) => {
      await cloudClubOwner(tx, club, 'summary');
      const settings = await saveSummary(tx, club.id, input);
      await accessAudit(tx, club.id, owner.id, null, 'summary.updated', null, { enabled: settings.enabled, recipientCount: settings.recipients.length, from: 'website' });
      return { settings };
    }));
  } catch (error) { return cloudError(error); }
}
