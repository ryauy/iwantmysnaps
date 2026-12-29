import { canAccess } from '@/lib/desktop';
import { NextRequest, NextResponse } from 'next/server';
import { cleanupOldSessions, cleanupSession, isDownloading } from '@/lib/cleanup';
import { isValidSessionId } from '@/lib/utils';

export async function POST(req: NextRequest) {
  if (!canAccess(req)) return new Response('Forbidden', { status: 403 });
  try {
    const body = await req.json();
    const { sessionId, cleanupAll } = body;

    if (cleanupAll) {
      if (process.env.IWANT_DESKTOP_TOKEN) return new Response('Forbidden', { status: 403 });
      // cleanup all sessions (set maxAge to 0 to clean everything)
      const stats = await cleanupOldSessions(0); // 0 = clean all sessions
      return NextResponse.json({ 
        success: true, 
        deleted: stats.deleted,
        failed: stats.failed,
        message: `Cleaned up ${stats.deleted} session${stats.deleted !== 1 ? 's' : ''}`
      });
    } else if (sessionId && isValidSessionId(sessionId)) {
      if (isDownloading(sessionId)) {
        return NextResponse.json({ success: false, error: 'ZIP download in progress' }, { status: 409 });
      }
      const success = await cleanupSession(sessionId);
      return NextResponse.json({ 
        success, 
        message: success ? 'Session cleaned up' : 'Failed to cleanup session'
      });
    } else {
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
    }
  } catch (error) {
    console.error('Cleanup API error:', error);
    return NextResponse.json({ 
      error: 'Cleanup failed', 
      message: error instanceof Error ? error.message : 'Unknown error'
    }, { status: 500 });
  }
}
