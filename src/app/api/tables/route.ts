import { NextResponse } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { getClubContext } from '@/lib/auth';

export async function GET() {
  const context = await getClubContext();
  if (!context) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const tables = await prisma.table.findMany({
    where: { 
      clubId: context.clubId, 
      isActive: true 
    },
    orderBy: {
      name: 'asc'
    }
  });

  return NextResponse.json(tables);
}

/**
 * POST /api/tables — Add a new table to the club
 */
export async function POST(req: Request) {
  const context = await getClubContext();
  if (!context) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { name, rates } = await req.json();

    const table = await prisma.table.create({
      data: {
        clubId: context.clubId,
        name: name || 'New Table',
        rates: rates || { '6 Ball': 100, '10 Ball': 140, 'Full Frame': 250, 'Century': 450 },
        isActive: true,
      }
    });

    // Bust cache on settings, dashboard, logs, and reports pages asynchronously (non-blocking)
    setTimeout(() => {
      revalidateTag('tables-tag');
      revalidateTag('logs-tag');
      revalidatePath('/settings');
      revalidatePath('/dashboard');
      revalidatePath('/log');
      revalidatePath('/reports');
    }, 0);

    return NextResponse.json(table);
  } catch (error: any) {
    console.error('[POST /api/tables] Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

/**
 * PUT /api/tables — Update a table's name and/or rates
 */
export async function PUT(req: Request) {
  const context = await getClubContext();
  if (!context) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { id, name, rates } = await req.json();

    if (!id) {
      return NextResponse.json({ error: 'Missing table id' }, { status: 400 });
    }

    // Verify ownership
    const existing = await prisma.table.findUnique({ where: { id } });
    if (!existing || existing.clubId !== context.clubId) {
      return NextResponse.json({ error: 'Table not found' }, { status: 404 });
    }

    const updated = await prisma.table.update({
      where: { id },
      data: {
        ...(name !== undefined && { name }),
        ...(rates !== undefined && { rates }),
      }
    });

    // Bust cache on settings, dashboard, logs, and reports pages asynchronously (non-blocking)
    setTimeout(() => {
      revalidateTag('tables-tag');
      revalidateTag('logs-tag');
      revalidatePath('/settings');
      revalidatePath('/dashboard');
      revalidatePath('/log');
      revalidatePath('/reports');
    }, 0);

    return NextResponse.json(updated);
  } catch (error: any) {
    console.error('[PUT /api/tables] Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

/**
 * DELETE /api/tables — Soft-delete a table (set isActive = false)
 */
export async function DELETE(req: Request) {
  const context = await getClubContext();
  if (!context) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { id } = await req.json();

    if (!id) {
      return NextResponse.json({ error: 'Missing table id' }, { status: 400 });
    }

    const existing = await prisma.table.findUnique({ where: { id } });
    if (!existing || existing.clubId !== context.clubId) {
      return NextResponse.json({ error: 'Table not found' }, { status: 404 });
    }

    await prisma.table.update({
      where: { id },
      data: { isActive: false }
    });

    // Bust cache on settings, dashboard, logs, and reports pages asynchronously (non-blocking)
    setTimeout(() => {
      revalidateTag('tables-tag');
      revalidateTag('logs-tag');
      revalidatePath('/settings');
      revalidatePath('/dashboard');
      revalidatePath('/log');
      revalidatePath('/reports');
    }, 0);

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('[DELETE /api/tables] Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
