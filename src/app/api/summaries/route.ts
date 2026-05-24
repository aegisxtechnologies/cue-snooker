import { NextResponse } from 'next/server';

export async function GET() {
  return NextResponse.json({ message: 'GET /api/summaries stub' });
}

export async function POST() {
  return NextResponse.json({ message: 'POST /api/summaries stub' });
}
