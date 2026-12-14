import { ProError } from '@/core/entitlements';
import { ownerReportData, ownerWebAccess, queryParams } from '@/lib/owner-web';
import { OwnerInputError, OwnerOverview } from '@/components/owner/OwnerViews';

export default async function OverviewPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  try {
    const { id } = await ownerWebAccess();
    const now = Date.now();
    const data = await ownerReportData(id, queryParams(await searchParams), now);
    return <OwnerOverview {...data} now={now}/>;
  } catch (error) {
    if (error instanceof ProError) return <OwnerInputError variant="Overview" message={error.message}/>;
    throw error;
  }
}
