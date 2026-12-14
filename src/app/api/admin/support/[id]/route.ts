import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { checkSuperAdmin, superAdminEmail } from '@/lib/adminAuth';

// PUT: Update support ticket status and administrative comments
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const isAuthorized = await checkSuperAdmin();
    if (!isAuthorized) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: ticketId } = await params;
    const { status, notes } = await req.json();

    if (!status) {
      return NextResponse.json({ error: 'Status is required.' }, { status: 400 });
    }

    const currentTicket = await prisma.supportTicket.findUnique({
      where: { id: ticketId }
    });

    if (!currentTicket) {
      return NextResponse.json({ error: 'Support ticket not found.' }, { status: 404 });
    }

    const isResolving = status === 'resolved' && currentTicket.status !== 'resolved';
    const resolvedAt = isResolving ? new Date() : currentTicket.resolvedAt;

    const updatedTicket = await prisma.$transaction(async (tx) => {
      const ticket = await tx.supportTicket.update({
        where: { id: ticketId },
        data: {
          status,
          notes: notes !== undefined ? notes : undefined,
          resolvedAt
        }
      });

      // Write system audit log
      await tx.auditLog.create({
        data: {
          actorEmail: superAdminEmail() ?? 'super-admin',
          action: 'UPDATE_TICKET',
          targetClubId: ticket.clubId,
          details: `Updated support ticket "${ticket.subject}" status to "${status}". Notes: ${notes || 'None'}`
        }
      });

      return ticket;
    });

    return NextResponse.json({ success: true, ticket: updatedTicket });
  } catch (error: any) {
    console.error('[API Admin Support PUT Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal server error.' }, { status: 500 });
  }
}
