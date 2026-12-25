import { NextResponse } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { getClubContext } from '@/lib/auth';
import { GAME_TYPES } from '@/lib/constants';
import { syncedAddTable, syncedRemoveTable, syncedReorderTables, syncedTables, syncedUpdateTable, whenSynced } from '@/lib/web-club-api';

const MAX_RATE = 1_000_000;

/** Table names and per-game rates feed every bill, so reject anything unusable. */
function cleanName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = value.trim();
  return name.length >= 1 && name.length <= 60 ? name : null;
}

function cleanRates(value: unknown): Record<string, number> | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const rates: Record<string, number> = {};
  for (const [gameType, amount] of Object.entries(value as Record<string, unknown>)) {
    if (!GAME_TYPES.includes(gameType as typeof GAME_TYPES[number])) return null;
    const rate = Number(amount);
    if (!Number.isInteger(rate) || rate < 0 || rate > MAX_RATE) return null;
    rates[gameType] = rate;
  }
  return rates;
}

/** Cache busting shared by every write below. */
function bustCaches() {
  setTimeout(() => {
    revalidateTag('tables-tag');
    revalidateTag('logs-tag');
    revalidatePath('/settings');
    revalidatePath('/dashboard');
    revalidatePath('/log');
    revalidatePath('/reports');
  }, 0);
}

export async function GET() {
  const context = await getClubContext();
  if (!context) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const synced = await whenSynced(context, syncedTables);
  if (synced) return synced;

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
    const body = await req.json();
    const synced = await whenSynced(context, club => syncedAddTable(club, body ?? {}));
    if (synced) return synced;
    const { name, rates } = body;

    const tableName = name === undefined ? 'New Table' : cleanName(name);
    if (!tableName) {
      return NextResponse.json({ error: 'Table name must be 1 to 60 characters' }, { status: 400 });
    }

    const defaults = { '6 Ball': 100, '10 Ball': 140, 'Full Frame': 250, 'Century': 450 };
    const tableRates = rates === undefined ? defaults : cleanRates(rates);
    if (!tableRates) {
      return NextResponse.json(
        { error: 'Rates must be whole numbers from 0 upwards, keyed by a known game type' },
        { status: 400 }
      );
    }

    const table = await prisma.table.create({
      data: {
        clubId: context.clubId,
        name: tableName,
        rates: tableRates,
        isActive: true,
      }
    });

    bustCaches();

    return NextResponse.json(table);
  } catch (error) {
    console.error('[POST /api/tables] Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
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
    const body = await req.json();
    const synced = await whenSynced(context, club => syncedUpdateTable(club, body ?? {}));
    if (synced) return synced;
    const { id, name, rates } = body;

    if (typeof id !== 'string' || !id) {
      return NextResponse.json({ error: 'Missing table id' }, { status: 400 });
    }

    const data: { name?: string; rates?: Record<string, number> } = {};

    if (name !== undefined) {
      const tableName = cleanName(name);
      if (!tableName) {
        return NextResponse.json({ error: 'Table name must be 1 to 60 characters' }, { status: 400 });
      }
      data.name = tableName;
    }

    if (rates !== undefined) {
      const tableRates = cleanRates(rates);
      if (!tableRates) {
        return NextResponse.json(
          { error: 'Rates must be whole numbers from 0 upwards, keyed by a known game type' },
          { status: 400 }
        );
      }
      data.rates = tableRates;
    }

    // Ownership is part of the WHERE clause, so another club's id matches no rows.
    const changed = await prisma.table.updateMany({
      where: { id, clubId: context.clubId },
      data
    });

    if (changed.count === 0) {
      return NextResponse.json({ error: 'Table not found' }, { status: 404 });
    }

    const updated = await prisma.table.findUnique({ where: { id } });

    bustCaches();

    return NextResponse.json(updated);
  } catch (error) {
    console.error('[PUT /api/tables] Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * PATCH /api/tables — Put the tables in a new order ({ order: [table ids] }). The order is part of a club shared with the phones;
 * a club that only lives on the website keeps its tables in name order.
 */
export async function PATCH(req: Request) {
  const context = await getClubContext();
  if (!context) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const synced = await whenSynced(context, club => syncedReorderTables(club, body ?? {}));
    if (synced) return synced;
    return NextResponse.json({ error: 'Tables are kept in name order until this club is connected to your phones.' }, { status: 409 });
  } catch (error) {
    console.error('[PATCH /api/tables] Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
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
    const body = await req.json();
    const synced = await whenSynced(context, club => syncedRemoveTable(club, body ?? {}));
    if (synced) return synced;
    const { id } = body;

    if (typeof id !== 'string' || !id) {
      return NextResponse.json({ error: 'Missing table id' }, { status: 400 });
    }

    const removed = await prisma.table.updateMany({
      where: { id, clubId: context.clubId },
      data: { isActive: false }
    });

    if (removed.count === 0) {
      return NextResponse.json({ error: 'Table not found' }, { status: 404 });
    }

    bustCaches();

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[DELETE /api/tables] Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
