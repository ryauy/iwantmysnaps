import { canAccess } from '@/lib/desktop';
import { trackDownload } from '@/lib/cleanup';
import { NextRequest, NextResponse } from 'next/server';
import archiver from 'archiver';
import path from 'node:path';
import os from 'node:os';
import { opendir } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { isValidSessionId } from '@/lib/utils';

async function containsMedia(directory: string): Promise<boolean> {
  const entries = await opendir(directory);
  for await (const entry of entries) {
    if (entry.isFile() && /\.(jpg|mp4)$/i.test(entry.name)) return true;
    if (entry.isDirectory() && await containsMedia(path.join(directory, entry.name))) return true;
  }
  return false;
}

async function serve(req: NextRequest, checkOnly: boolean) {
  if (!canAccess(req)) return new Response('Forbidden', { status: 403 });
  const sessionId = req.nextUrl.searchParams.get('sessionId');
  if (!isValidSessionId(sessionId)) return new NextResponse('Invalid session.', { status: 400 });
  const dir = path.join(os.tmpdir(), 'exportsnaps', sessionId, 'processed');
  if (!await containsMedia(dir).catch(() => false)) {
    return new NextResponse('No saved media available. Check the ZIP parts or start a new session.', { status: 404 });
  }

  if (checkOnly) return new NextResponse(null, { headers: { 'Cache-Control': 'no-store' } });
  const archive = archiver('zip', { store: true });
  trackDownload(sessionId, archive);
  const stream = Readable.toWeb(archive);
  archive.on('warning', error => archive.destroy(error));
  archive.directory(dir, false);
  archive.finalize().catch(error => archive.destroy(error));
  return new NextResponse(stream as ReadableStream<Uint8Array>, {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': 'attachment; filename="snapchat_memories_' + sessionId + '.zip"',
      'Cache-Control': 'no-store',
    },
  });
}

export function HEAD(req: NextRequest) {
  return serve(req, true);
}

export function GET(req: NextRequest) {
  return serve(req, false);
}
