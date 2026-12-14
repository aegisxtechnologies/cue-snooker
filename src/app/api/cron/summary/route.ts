import { cloudError, requireCronSecret } from '@/lib/pro-cloud-access';
import { runCloudJob } from '@/lib/pro-cloud-jobs';
import { proJson } from '@/lib/pro-http';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export async function POST(request: Request) {
  try {
    requireCronSecret(request);
    const result = await runCloudJob('summary');
    return proJson(result, result.failed ? 500 : 200);
  } catch (error) { return cloudError(error); }
}
