import { ProError } from '../core/entitlements';
import { ownerPageSize, ownerReportCsv } from '../core/owner-report';
import { ownerReportData, ownerWebAccess } from './owner-web';

const headers = { 'Cache-Control': 'private, no-store' };
export async function ownerReportResponse(request: Request, variant: 'overview' | 'reports' | 'csv') {
  try {
    const { id } = await ownerWebAccess();
    const query = new URL(request.url).searchParams;
    const { report, ...filters } = await ownerReportData(id, query);
    if (variant === 'csv') return new Response(ownerReportCsv(report), {
      headers: { ...headers, 'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="cuecloud-${report.range.first}-${report.range.last}.csv"` },
    });
    const { bills, ...totals } = report;
    const totalPages = Math.max(1, Math.ceil(bills.length / ownerPageSize));
    const page = Math.min(totalPages, Math.max(1, Number.parseInt(query.get('page') ?? '1', 10) || 1));
    return Response.json({ ...filters, ...totals, ...(variant === 'reports' ? {
      bills: bills.slice((page - 1) * ownerPageSize, page * ownerPageSize), page, totalPages, billCount: bills.length,
    } : {}) }, { headers });
  } catch (error) {
    if (error instanceof ProError) return Response.json({ error: error.message, code: error.code }, { status: error.status, headers });
    return Response.json({ error: 'The workspace is unavailable. Try again shortly.' }, { status: 503, headers });
  }
}
