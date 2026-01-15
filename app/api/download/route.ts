import { NextRequest, NextResponse } from 'next/server';
import archiver from 'archiver';
import path from 'path';
import os from 'os';
import fs from 'fs-extra';
import { PassThrough } from 'stream';
import { isValidSessionId } from '@/lib/utils';

export async function GET(req: NextRequest) {
  const searchParams = req.nextUrl.searchParams;
  const sessionId = searchParams.get('sessionId');

  if (!isValidSessionId(sessionId)) {
    return new NextResponse('Invalid sessionId', { status: 400 });
  }

  const tempDir = path.join(os.tmpdir(), 'exportsnaps', sessionId);
  const processedDir = path.join(tempDir, 'processed');

  if (!fs.existsSync(processedDir)) {
    return new NextResponse('Session processing not found', { status: 404 });
  }

  // create a passthrough stream to pipe the zip content
  const stream = new PassThrough();
  // use store: true (no compression) because jpegs/mp4s are already compressed.
  // this is significantly faster and uses less cpu.
  const archive = archiver('zip', {
    store: true
  });

  // handle errors
  archive.on('error', (err) => {
    console.error('Archiver error:', err);
    // note: if headers are already sent, this might crash or just cut off.
  });

  // pipe archive data to the stream
  archive.pipe(stream);

  // append files from the processed directory
  archive.directory(processedDir, false);

  // finalize the archive (this indicates we are done appending files)
  archive.finalize();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return new NextResponse(stream as any, {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="snapchat_memories_${sessionId}.zip"`,
    },
  });
}
