import { canAccess } from '@/lib/desktop';
import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs-extra';
import path from 'path';
import os from 'os';
import { isValidSessionId } from '@/lib/utils';

export async function GET(req: NextRequest) {
  if (!canAccess(req)) return new Response('Forbidden', { status: 403 });
  const searchParams = req.nextUrl.searchParams;
  const sessionId = searchParams.get('sessionId');

  if (!isValidSessionId(sessionId)) {
    return NextResponse.json({ error: 'Invalid sessionId' }, { status: 400 });
  }

  const tempDir = path.join(os.tmpdir(), 'exportsnaps', sessionId);
  const errorsPath = path.join(tempDir, 'errors.json');

  try {
    if (await fs.pathExists(errorsPath)) {
      const errors = await fs.readJson(errorsPath);
      return NextResponse.json({ errors: Array.isArray(errors) ? errors : [] });
    }
    return NextResponse.json({ errors: [] });
  } catch (error) {
    console.error('Error loading errors:', error);
    return NextResponse.json({ errors: [] });
  }
}
