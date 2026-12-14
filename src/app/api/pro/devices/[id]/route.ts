import { renameDevice, signOutDevice } from '@/core/pro-devices';
import { deviceDeps, verifiedOwner } from '@/lib/pro-auth';
import { proError, proJson, proOptions, readJson } from '@/lib/pro-http';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Rename (PATCH) or sign out (DELETE) one device of this owner. DELETE stops the device's token and ends its sessions;
// nothing is deleted from the club and the data stays on the device.
export const OPTIONS = proOptions;
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await verifiedOwner(request);
    const { id } = await context.params;
    return proJson({ device: await renameDevice(deviceDeps(), user.id, id, await readJson(request)) });
  } catch (error) { return proError(error); }
}
export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await verifiedOwner(request);
    const { id } = await context.params;
    await signOutDevice(deviceDeps(), user.id, id);
    return proJson({ ok: true });
  } catch (error) { return proError(error); }
}
