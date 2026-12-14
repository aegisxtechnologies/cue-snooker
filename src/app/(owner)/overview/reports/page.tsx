import { ProError } from '@/core/entitlements';
import { ownerReportData, ownerWebAccess, queryParams } from '@/lib/owner-web';
import { OwnerInputError, OwnerReports } from '@/components/owner/OwnerViews';

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  try {
    const { id } = await ownerWebAccess();
    const query = queryParams(await searchParams);
    const data = await ownerReportData(id, query);
    const requestedPage = Number.parseInt(query.get('page') ?? '1', 10) || 1;
    return <OwnerReports {...data} requestedPage={requestedPage}/>;
  } catch (error) {
    if (error instanceof ProError) return <OwnerInputError variant="Reports" message={error.message}/>;
    throw error;
  }
}
