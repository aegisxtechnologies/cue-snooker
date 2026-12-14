import { adminWrite } from '@/lib/admin-write';
import { setSwitch } from '@/lib/admin-settings';
import { validateSwitchRequest } from '@/core/admin-settings';

export const dynamic = 'force-dynamic';

/** Turns a platform switch on or off and writes the audit row. Super admin only. */
export async function PUT(request: Request) {
  return adminWrite(request, { maxBytes: 512, failure: 'The switch was not saved. Try again.' }, async (body, adminEmail) => {
    const { key, enabled } = validateSwitchRequest(body);
    const result = await setSwitch(key, enabled, adminEmail);
    return { changed: result.changed, message: result.message };
  });
}
