import { ownerReportResponse } from '@/lib/owner-web-http';
export const dynamic = 'force-dynamic';
export function GET(request: Request) { return ownerReportResponse(request, 'overview'); }
