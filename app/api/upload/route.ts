import { canAccess } from '@/lib/desktop';
import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import fs from 'fs-extra';
import path from 'node:path';
import os from 'node:os';
import { pipeline } from 'node:stream/promises';
import { isZipFile } from '@/lib/zip';
import { isValidSessionId } from '@/lib/utils';
import { config } from '@/lib/config';

export async function POST(req: NextRequest) {
  if (!canAccess(req)) return new Response('Forbidden', { status: 403 });
  const previous = req.headers.get('x-session-id');
  if (previous && !isValidSessionId(previous)) {
    return NextResponse.json({ error: 'Invalid upload session.' }, { status: 400 });
  }
  const sessionId = previous || randomUUID();
  const dir = path.join(os.tmpdir(), 'exportsnaps', sessionId);
  const name = req.headers.get('x-file-name')?.toLowerCase() || '';
  const type = req.headers.get('content-type')?.toLowerCase() || '';
  const ext = name.match(/\.(zip|json|html)$/)?.[1] || ['zip', 'json', 'html'].find(e => type.includes(e));
  if (!req.body || !ext) {
    return NextResponse.json({ error: 'Choose Snapchat ZIPs or a JSON or HTML history.' }, { status: 400 });
  }

  // Each part gets its own private name. An incomplete upload never enters
  // the collection that analysis reads.
  const target = path.join(dir, randomUUID() + '.' + ext);
  const partial = target + '.part';
  if (previous && (!await fs.pathExists(dir) || await fs.pathExists(path.join(dir, 'memories.json')))) {
    return NextResponse.json({ error: 'This upload has ended. Select all the parts again.' }, { status: 409 });
  }

  try {
    if (!previous) await fs.ensureDir(dir, { mode: 0o700 });
    const reader = req.body.getReader();
    async function* chunks() {
      let size = 0;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.length;
          if (size > config.maxUploadSize) throw new Error('Each ZIP must be 5 GB or smaller.');
          if (ext !== 'zip' && size > config.maxHistorySize) throw new Error('History file exceeds 128 MB.');
          yield value;
        }
      } finally {
        reader.releaseLock();
      }
    }
    await pipeline(chunks(), fs.createWriteStream(partial, { mode: 0o600 }), { signal: req.signal });
    if (ext === 'zip' && !await isZipFile(partial)) throw new Error('Invalid ZIP. Download this part again.');
    if (ext === 'json' && !await fs.readJson(partial, { throws: false })) throw new Error('Invalid JSON history.');
    await fs.rename(partial, target);
    return NextResponse.json({ sessionId, isZip: ext === 'zip' });
  } catch (error) {
    await fs.remove(previous ? partial : dir).catch(() => {});
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Upload failed.' }, { status: 400 });
  }
}
