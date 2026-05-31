import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { checkSuperAdmin } from '@/lib/adminAuth';

export const dynamic = 'force-dynamic';

// GET: Retrieve all support tickets across all clubs
export async function GET(req: Request) {
  try {
    const isAuthorized = await checkSuperAdmin();
    if (!isAuthorized) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const status = searchParams.get('status'); // open, in_progress, resolved

    const whereClause: any = {};
    if (status) whereClause.status = status;

    const tickets = await prisma.supportTicket.findMany({
      where: whereClause,
      orderBy: { createdAt: 'desc' },
      include: {
        club: {
          select: { name: true, city: true }
        }
      }
    });

    const formattedTickets = tickets.map(ticket => ({
      id: ticket.id,
      clubId: ticket.clubId,
      clubName: ticket.club?.name || 'Unknown Club',
      clubCity: ticket.club?.city || 'Unknown City',
      subject: ticket.subject,
      status: ticket.status,
      notes: ticket.notes,
      createdAt: ticket.createdAt,
      resolvedAt: ticket.resolvedAt
    }));

    return NextResponse.json({ tickets: formattedTickets });
  } catch (error: any) {
    console.error('[API Admin Support GET Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal server error.' }, { status: 500 });
  }
}

// POST: Create a support ticket (accessible by anyone, e.g. club owners file a ticket)
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { clubId, subject, notes } = body;

    if (!clubId || !subject) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const ticket = await prisma.supportTicket.create({
      data: {
        clubId,
        subject,
        notes: notes || '',
        status: 'open'
      }
    });

    return NextResponse.json({ success: true, ticket });
  } catch (error: any) {
    console.error('[API Support Create POST Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal server error.' }, { status: 500 });
  }
}
