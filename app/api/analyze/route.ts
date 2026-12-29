import { canAccess } from '@/lib/desktop';
import { NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import fs from 'fs-extra';
import path from 'node:path';
import os from 'node:os';
import { openExport, readHistory } from '@/lib/zip';
import { parseHistory, reconcile, type MemoryEntry } from '@/lib/history';
import { matchMedia } from '@/lib/match';
import { isValidSessionId } from '@/lib/utils';

export async function POST(req: Request) {
  if (!canAccess(req)) return new Response('Forbidden', { status: 403 });
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
  // Raw JSON posts are also supported for older clients.
  const sessionId = body.sessionId ?? randomUUID();
  if (!isValidSessionId(sessionId)) return NextResponse.json({ error: 'Invalid session.' }, { status: 400 });
  const dir = path.join(os.tmpdir(), 'exportsnaps', sessionId);
  if (!body.sessionId) await fs.ensureDir(dir, { mode: 0o700 });
  if (!await fs.pathExists(dir)) return NextResponse.json({ error: 'Upload expired.' }, { status: 404 });

  let bundle;
  try {
    bundle = await openExport(dir);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Invalid ZIP.' }, { status: 400 });
  }
  try {
    const histories: MemoryEntry[][] = [];
    const warnings: string[] = [];
    let rejected = 0;
    const add = (raw: unknown, html = false) => {
      const parsed = parseHistory(raw, html);
      histories.push(parsed.rows);
      rejected += parsed.rejected;
    };

    if (!body.sessionId) add(body);
    const sources = bundle.histories.map(member => ({
      name: member.entry.fileName,
      read: () => readHistory(member),
    }));
    for (const name of await fs.readdir(dir)) {
      if (/\.(json|html)$/.test(name) && isValidSessionId(path.parse(name).name)) {
        sources.push({ name, read: () => fs.readFile(path.join(dir, name), 'utf8') });
      }
    }

    // Prefer structured fields, but don't discard HTML-only memories.
    const isHtml = (name: string) => /\.html$/i.test(name);
    sources.sort((a, b) => Number(isHtml(a.name)) - Number(isHtml(b.name)) || a.name.localeCompare(b.name));
    for (const source of sources) {
      try {
        const content = (await source.read()).replace(/^\uFEFF/, '');
        if (isHtml(source.name)) add(content, true);
        else add(JSON.parse(content));
      } catch {
        warnings.push('One history file could not be read. Check the original export.');
      }
    }
    if (rejected) warnings.push('Skipped ' + rejected + (rejected === 1 ? ' history row' : ' history rows') +
      ' with an invalid date or media type.');
    const rows = reconcile(histories);
    const { memories, missing, remote, unverified } = matchMedia(rows, bundle.media);
    if (!memories.length) {
      const error = missing
        ? 'The history has no usable download links. Select all ZIP parts together, including the ones with media.'
        : 'No memories found. Select all the original Snapchat ZIPs or a history with download links.';
      return NextResponse.json({ error }, { status: 400 });
    }
    if (missing) warnings.push(missing + (missing === 1 ? ' history entry' : ' history entries') +
      ' could not be matched to files. Check that all ZIP parts are included.');
    if (unverified) warnings.push(unverified + (unverified === 1 ? ' file has' : ' files have') +
      ' no definite history match. We’ll skip adding dates and locations to ' + (unverified === 1 ? 'it.' : 'them.'));
    if (bundle.orphanCount) warnings.push(bundle.orphanCount + (bundle.orphanCount === 1 ? ' overlay has' : ' overlays have') +
      ' no matching photo or video. Include the other ZIP parts.');

    await fs.writeJson(path.join(dir, 'memories.json'), memories, { mode: 0o600 });
    const videos = memories.filter(m => m['Media Type'] === 'Video').length;
    const photos = memories.length - videos;
    const bytes = memories.reduce((sum, item) => {
      const original = item.localId && bundle.media.get(item.localId);
      return sum + (original ? original.main.entry.uncompressedSize + (original.overlay?.entry.uncompressedSize || 0)
        : (item['Media Type'] === 'Image' ? 2 : 10) * 1024 ** 2);
    }, 0);
    const totalSizeEstimate = bytes >= 1024 ** 3 ? (bytes / 1024 ** 3).toFixed(2) + ' GB'
      : bytes >= 1024 ** 2 ? (bytes / 1024 ** 2).toFixed(1) + ' MB' : Math.ceil(bytes / 1024) + ' KB';
    return NextResponse.json({
      sessionId, fromZip: bundle.parts > 0, parts: bundle.parts,
      totalMemories: memories.length, photos, videos, remote, warnings,
      totalSizeEstimate,
    });
  } finally {
    bundle.close();
  }
}
