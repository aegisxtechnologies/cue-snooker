import { NextResponse } from 'next/server';
import { checkSuperAdmin } from '@/lib/adminAuth';
import fs from 'fs';
import path from 'path';

const ANNOUNCEMENTS_PATH = path.join(process.cwd(), 'src/data/announcements.json');

// Ensure directory and file exists
function ensureFileExists() {
  const dir = path.dirname(ANNOUNCEMENTS_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (!fs.existsSync(ANNOUNCEMENTS_PATH)) {
    fs.writeFileSync(ANNOUNCEMENTS_PATH, JSON.stringify([]));
  }
}

// GET: Retrieve announcements
export async function GET(req: Request) {
  try {
    ensureFileExists();
    const data = fs.readFileSync(ANNOUNCEMENTS_PATH, 'utf-8');
    const announcements = JSON.parse(data);
    
    // Optional filtering by clubId (for club dashboard)
    const { searchParams } = new URL(req.url);
    const clubId = searchParams.get('clubId');

    if (clubId) {
      const filtered = announcements.filter((a: any) => !a.targetClubId || a.targetClubId === clubId);
      return NextResponse.json({ announcements: filtered });
    }

    return NextResponse.json({ announcements });
  } catch (error: any) {
    console.error('[API Announcements GET Error]:', error);
    return NextResponse.json({ error: 'Failed to retrieve announcements.' }, { status: 500 });
  }
}

// POST: Publish a new announcement
export async function POST(req: Request) {
  try {
    const isAuthorized = await checkSuperAdmin();
    if (!isAuthorized) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    ensureFileExists();
    const { content, targetClubId, targetClubName } = await req.json();

    if (!content || content.trim().length === 0) {
      return NextResponse.json({ error: 'Content is required.' }, { status: 400 });
    }

    const data = fs.readFileSync(ANNOUNCEMENTS_PATH, 'utf-8');
    const announcements = JSON.parse(data);

    const newAnnouncement = {
      id: crypto.randomUUID(),
      content: content.trim(),
      targetClubId: targetClubId || null,
      targetClubName: targetClubName || 'All Clubs',
      createdAt: new Date().toISOString()
    };

    // Add to the beginning of the array (most recent first)
    announcements.unshift(newAnnouncement);
    fs.writeFileSync(ANNOUNCEMENTS_PATH, JSON.stringify(announcements, null, 2));

    return NextResponse.json({ success: true, announcement: newAnnouncement });
  } catch (error: any) {
    console.error('[API Announcements POST Error]:', error);
    return NextResponse.json({ error: 'Failed to publish announcement.' }, { status: 500 });
  }
}
