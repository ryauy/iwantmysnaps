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
    const html = `
<!DOCTYPE html>
<html>
<head>
  <title>Session Not Found</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #09090b; color: #fafafa; display: flex; height: 100vh; align-items: center; justify-content: center; margin: 0; }
    .card { background: #18181b; padding: 3rem; border-radius: 1rem; border: 1px solid #27272a; max-width: 420px; text-align: center; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06); }
    h1 { margin-top: 0; color: #fafafa; font-size: 1.5rem; letter-spacing: -0.025em; margin-bottom: 1rem; }
    p { color: #a1a1aa; margin-bottom: 2rem; line-height: 1.5; }
    a { display: inline-flex; align-items: center; justify-content: center; background: #fffc00; color: #000; padding: 0.75rem 1.5rem; text-decoration: none; border-radius: 0.5rem; font-weight: 600; font-size: 0.875rem; transition: opacity 0.2s; }
    a:hover { opacity: 0.9; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Session Expired</h1>
    <p>This download link is no longer valid. The session may have been cleaned up or expired.</p>
    <a href="/">Start Over</a>
  </div>
</body>
</html>`;
    return new NextResponse(html, { 
      status: 404,
      headers: { 'Content-Type': 'text/html' }
    });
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
