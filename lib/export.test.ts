import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { buffer } from 'node:stream/consumers';
import archiver from 'archiver';
import { exiftool } from 'exiftool-vendored';
import { NextRequest } from 'next/server';
import sharp from 'sharp';
import yauzl from 'yauzl';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { POST as upload } from '@/app/api/upload/route';
import { POST as analyze } from '@/app/api/analyze/route';
import { GET as processFiles } from '@/app/api/process/route';
import { GET as download } from '@/app/api/download/route';
import { POST as cleanup } from '@/app/api/cleanup/route';

const date = new Date('2024-03-16T01:15:00Z');
const id = 'A1B2C3D4-E5F6-47A8-9B0C-1D2E3F4A5B6C';
const stem = '2024-03-16_' + id;
const row = {
  Date: '2024-03-16 01:15:00 UTC', 'Media Type': 'Image',
  Location: 'Latitude, Longitude: 37.774900, -122.41940',
  'Download Link': '', 'Media Download Url': '',
};
const linked = { ...row, 'Download Link': 'https://example.invalid/?mid=' + id };
const history = (...rows: object[]) => JSON.stringify({ 'Saved Media': rows });
const manifest = 'json/memories_history.json';
const main = 'memories/' + stem + '-main.jpg';
const overlay = 'memories/' + stem + '-overlay.png';
const base = 'http://localhost/api/';
let photo: Buffer, sticker: Buffer, tmp: string;

beforeAll(async () => {
  photo = await sharp({ create: { width: 48, height: 64, channels: 3, background: 'blue' } }).jpeg().toBuffer();
  // Snapchat also stores WebP stickers with a .png suffix.
  sticker = await sharp({ create: { width: 48, height: 64, channels: 4, background: 'red' } }).webp().toBuffer();
});

beforeEach(async () => {
  tmp = await mkdtemp(path.join(os.tmpdir(), 'iwant-test-'));
  for (const name of ['TMPDIR', 'TMP', 'TEMP']) vi.stubEnv(name, tmp);
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('unexpected network request')));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await rm(tmp, { recursive: true, force: true });
});

async function send(parts: Record<string, Buffer | string>[]) {
  let sessionId = '';
  for (const files of parts) {
    const zip = archiver('zip');
    const bytes = buffer(zip);
    for (const [name, data] of Object.entries(files)) zip.append(data, { name, date });
    await zip.finalize();
    const res = await upload(new NextRequest(base + 'upload', {
      method: 'POST', body: new Uint8Array(await bytes),
      headers: { 'content-type': 'application/zip', 'x-session-id': sessionId },
    }));
    expect(res.status).toBe(200);
    const data = await res.json();
    if (sessionId) expect(data.sessionId).toBe(sessionId);
    sessionId = data.sessionId;
  }
  const response = await analyze(new Request(base + 'analyze', {
    method: 'POST', body: JSON.stringify({ sessionId }),
  }));
  return { status: response.status, ...(await response.json()) };
}

async function run(sessionId: string, settings = '') {
  const res = await processFiles(new NextRequest(base + 'process?sessionId=' + sessionId + settings));
  return (await res.text()).split('\n').filter(s => s.startsWith('data: ')).map(s => JSON.parse(s.slice(6)));
}

async function files(sessionId: string) {
  const res = await download(new NextRequest(base + 'download?sessionId=' + sessionId));
  expect(res.status).toBe(200);
  const archive = Buffer.from(await res.arrayBuffer());
  const zip = await yauzl.fromBufferPromise(archive, { autoClose: false });
  const contents: Record<string, Buffer> = {};
  try {
    for await (const entry of zip.eachEntry()) {
      if (!entry.fileName.endsWith('/')) contents[entry.fileName] = await buffer(await zip.openReadStreamPromise(entry));
    }
    return contents;
  } finally {
    zip.close();
  }
}

it('protects a download on start over, then removes only this session and keeps the saved files', async () => {
  const part = { [manifest]: history(row), [main]: photo };
  const { sessionId } = await send([part]);
  const next = await send([part]);
  const cwd = vi.spyOn(process, 'cwd').mockReturnValue(tmp);
  try {
    await run(sessionId, '&saveLocal=true');
  } finally {
    cwd.mockRestore();
  }
  const saved = path.join(tmp, 'memories_output', '2024-03-16_01-15-00.jpg');
  const bytes = await readFile(saved);
  const reset = () => cleanup(new NextRequest(base + 'cleanup', {
    method: 'POST', body: JSON.stringify({ sessionId }),
  }));
  const url = base + 'download?sessionId=' + sessionId;
  const [first, second] = await Promise.all([download(new NextRequest(url)), download(new NextRequest(url))]);
  expect(first.ok && second.ok).toBe(true);
  await second.body!.cancel();
  expect((await reset()).status).toBe(409);
  expect((await first.arrayBuffer()).byteLength).toBeGreaterThan(bytes.length);
  expect(Object.values(await files(sessionId))).toEqual([bytes]);
  expect(await (await reset()).json()).toMatchObject({ success: true });
  await expect(readdir(path.join(tmp, 'exportsnaps', sessionId))).rejects.toHaveProperty('code', 'ENOENT');
  expect((await download(new NextRequest(url))).status).toBe(404);
  expect(await readFile(saved)).toEqual(bytes);
  expect((await run(next.sessionId)).at(-1)).toMatchObject({ photos: 1 });
});

it('restores a nested, linkless photo and sticker from the actual download', async () => {
  const data = await send([{ [manifest]: history(row), [main]: photo, [overlay]: sticker }]);
  expect(data.totalMemories).toBe(1);
  const events = await run(data.sessionId, '&timezone=America/New_York&organizeByDay=true');
  expect(events.at(-1)).toMatchObject({ type: 'complete', errorCount: 0 });
  const output = await files(data.sessionId);
  expect(Object.keys(output)).toEqual(['2024-03-15/2024-03-15_21-15-00.jpg']);
  const image = sharp(Object.values(output)[0]);
  expect((await image.raw().toBuffer())[0]).toBeGreaterThan(220);
  expect((await image.metadata()).exif).toBeDefined();
  expect(fetch).not.toHaveBeenCalled();
});

it('joins main files and overlays across ZIPs, including a media-only first part', async () => {
  const data = await send([{ [main]: photo }, { [manifest]: history(linked), [overlay]: sticker }]);
  expect(data.totalMemories).toBe(1);
  const events = await run(data.sessionId);
  expect(events.at(-1)).toMatchObject({ type: 'complete', errorCount: 0 });
  const output = await files(data.sessionId);
  expect((await sharp(Object.values(output)[0]).raw().toBuffer())[0]).toBeGreaterThan(220);
  expect(fetch).not.toHaveBeenCalled();
});

it('keeps original media but reports a broken overlay instead of claiming a complete merge', async () => {
  const data = await send([{
    [manifest]: history(linked), [stem + '-main.jpg']: photo, [stem + '-overlay.png']: 'broken',
  }]);
  const events = await run(data.sessionId);
  expect(events.at(-1)).toMatchObject({ type: 'complete', errorCount: 0, warningCount: 1 });
  expect(events.find(e => e.type === 'warning')?.message).toMatch(/overlay|caption/i);
  const output = await files(data.sessionId);
  expect((await sharp(Object.values(output)[0]).raw().toBuffer())[2]).toBeGreaterThan(220);
});

it('uses the union of two histories in either order and does not count repeated IDs twice', async () => {
  const html = [id, 'second', 'third'].map(mid =>
    '<tr><td>' + row.Date + '</td><td>Image</td><td></td><td>' +
    '<a onclick="downloadMemories(\'https://example.invalid/?x=1&amp;mid=' + mid + '\')">Save</a></td></tr>',
  ).join('');
  const onlyJson = { ...linked, 'Download Link': 'https://example.invalid/?mid=fourth' };
  const parts = { [manifest]: history(linked, linked, onlyJson), 'html/memories_history.html': html };
  for (const files of [parts, Object.fromEntries(Object.entries(parts).reverse())]) {
    expect((await send([files])).totalMemories).toBe(4);
  }
});

it('refuses an empty ZIP when all downloads fail', async () => {
  vi.mocked(fetch).mockImplementation(async () => new Response(null, { status: 403 }));
  const { sessionId } = await send([{ [manifest]: history(linked) }]);
  const events = await run(sessionId);
  expect(events.at(-1)).toMatchObject({ type: 'complete', errorCount: 1 });
  expect((await download(new NextRequest(base + 'download?sessionId=' + sessionId))).ok).toBe(false);
  expect(JSON.stringify(events)).not.toContain(linked['Download Link']);
});

it('keeps video frames and the audio stream after applying a sticker', async () => {
  const video = execFileSync('ffmpeg', [
    '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=blue:s=48x64:r=10:d=1',
    '-f', 'lavfi', '-i', 'anullsrc', '-t', '1', '-c:v', 'libx264', '-c:a', 'aac',
    '-f', 'mp4', '-movflags', 'empty_moov+frag_keyframe', 'pipe:1',
  ]);
  const data = await send([{
    [manifest]: history({ ...row, 'Media Type': 'Video' }),
    [main.replace('.jpg', '.mp4')]: video, [overlay]: sticker,
  }]);
  const events = await run(data.sessionId, '&timezone=America/New_York');
  expect(events.at(-1)).toMatchObject({ type: 'complete', errorCount: 0, warningCount: 0 });
  const input = Object.values(await files(data.sessionId))[0];
  const tags = JSON.parse(execFileSync('ffprobe', [
    '-loglevel', 'error', '-show_entries', 'format_tags', '-of', 'json', 'pipe:0',
  ], { input }).toString()).format.tags;
  expect(tags.creation_time).toMatch(/^2024-03-16T01:15:00/);
  expect(tags['com.apple.quicktime.creationdate']).toMatch(/^2024-03-15T21:15:00-04:?00/);
  expect(tags['com.apple.quicktime.location.ISO6709']).toMatch(/^\+37\.77490*-122\.41940*\//);
  const timestamps = (data: Buffer): string[] => JSON.parse(execFileSync('ffprobe', [
    '-loglevel', 'error', '-show_entries', 'frame=media_type,pts_time', '-of', 'json', 'pipe:0',
  ], { input: data }).toString()).frames.map(({ media_type, pts_time }: { media_type: string; pts_time: string }) =>
    media_type + '/' + pts_time);
  const frames = timestamps(video);
  expect(frames).toContain('audio/0.000000');
  const saved = timestamps(input);
  for (const track of ['video/', 'audio/']) {
    // MP4 can interleave the two streams differently without changing playback.
    expect(saved.filter(t => t.startsWith(track))).toEqual(frames.filter(t => t.startsWith(track)));
  }
  const rgb = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', 'pipe:0', '-pix_fmt', 'rgb24', '-fps_mode', 'passthrough', '-f', 'rawvideo', 'pipe:1'], { input });
  expect(rgb.length).toBe(48 * 64 * 3 * 10);
  for (let i = 0; i < rgb.length; i += 48 * 64 * 3) expect(rgb[i]).toBeGreaterThan(220);
});

it('requires the missing media part when a history has no downloads', async () => {
  const data = await send([{ [manifest]: history(row) }]);
  expect(data.status).toBe(400);
  expect(data.error).toMatch(/ZIP parts/);
});

it('reads long compressed HTML and uses the exact ID even when the ZIP clock disagrees', async () => {
  const html = '<!--' + 'abc123'.repeat(100000) + '--><tr>\n<td>2024-04-01 12:13:15 UTC</td>' +
    '<td>Photo</td><td></td><td><a href="' + linked['Download Link'] + '">Save</a></td></tr>';
  const data = await send([{ 'html/memories_history.html': html, [main]: photo }]);
  expect(data).toMatchObject({ totalMemories: 1, remote: 0, warnings: [] });
  await run(data.sessionId);
  expect(Object.keys(await files(data.sessionId))).toEqual(['2024-04-01_12-13-15.jpg']);
  expect(fetch).not.toHaveBeenCalled();
});

it('keeps the capture date without writing a placeholder GPS pin or counting duplicate rows as lost', async () => {
  const blank = { ...row, Location: 'Latitude, Longitude: 0.0, 0.0' };
  const data = await send([{ [manifest]: history(blank, blank), [main]: photo }]);
  expect(data).toMatchObject({ totalMemories: 1, remote: 0 });
  expect(data.warnings.join(' ')).not.toMatch(/miss|could not|no definite|ZIP parts/i);
  await run(data.sessionId);
  const saved = await files(data.sessionId);
  const sample = path.join(tmp, 'saved.jpg');
  await writeFile(sample, saved['2024-03-16_01-15-00.jpg']);
  const tags = await exiftool.read(sample);
  expect(tags.DateTimeOriginal?.toString()).toContain('2024');
  expect(tags.GPSLatitude).toBeUndefined();
  expect(tags.GPSLongitude).toBeUndefined();
});

it.each([[0, 36], [51, 0]])('keeps a real location with one zero coordinate (%i, %i)', async (lat, lon) => {
  const located = { ...row, Location: `${lat}, ${lon}` };
  const { sessionId } = await send([{ [manifest]: history(located), [main]: photo }]);
  await run(sessionId);
  const sample = path.join(tmp, 'photo.jpg');
  await writeFile(sample, Object.values(await files(sessionId))[0]);
  expect(await exiftool.read(sample)).toMatchObject({ GPSLatitude: lat, GPSLongitude: lon });
});

it('keeps both ambiguous photos with no invented EXIF, including when another history lists their IDs', async () => {
  const other = { ...row, Location: '10, 20' };
  const html = [id, 'second'].map(mid =>
    '<tr><td>' + row.Date + '</td><td>Image</td><td></td>' +
    '<td><a href="https://example.invalid/?mid=' + mid + '">Save</a></td></tr>',
  ).join('');
  for (const extra of ['', html]) {
    const data = await send([{
      [manifest]: history(other, row), [main]: photo, [main.replace(id, 'second')]: photo,
      'html/memories_history.html': extra,
    }]);
    expect(data).toMatchObject({ totalMemories: 2, remote: 0 });
    expect(data.warnings.length).toBeGreaterThan(0);
    const events = await run(data.sessionId);
    expect(events.at(-1)).toMatchObject({ photos: 2, errorCount: 0 });
    const output = Object.values(await files(data.sessionId));
    expect(output).toHaveLength(2);
    for (const bytes of output) {
      // A known ID can supply the time but never guess the GPS from row order.
      const meta = await sharp(bytes).metadata();
      if (!extra) expect(meta.exif).toBeUndefined();
      else {
        const sample = path.join(tmp, 'sample.jpg');
        await writeFile(sample, bytes);
        expect((await exiftool.read(sample)).GPSLatitude).toBeUndefined();
      }
    }
  }
});

it('preserves a pre-existing local file and does not copy it again on resume', async () => {
  const { sessionId } = await send([{ [manifest]: history(linked), [main]: photo }]);
  const dir = path.join(tmp, 'memories_output');
  await mkdir(dir);
  const old = path.join(dir, '2024-03-16_01-15-00.jpg');
  await writeFile(old, 'older photo');
  const cwd = vi.spyOn(process, 'cwd').mockReturnValue(tmp);
  try {
    const final = (await run(sessionId, '&saveLocal=true')).at(-1);
    expect(final).toMatchObject({ photos: 1, warningCount: 0 });
    expect((await run(sessionId, '&saveLocal=true&offset=1')).at(-1)).toEqual(final);
    expect(await readFile(old, 'utf8')).toBe('older photo');
    expect(await readdir(dir)).toHaveLength(2);
  } finally {
    cwd.mockRestore();
  }
});

it('never counts a truncated JPEG with a readable header as a recovered photo', async () => {
  const damaged = photo.subarray(0, photo.length - 12);
  expect((await sharp(damaged).metadata()).width).toBe(48);
  const { sessionId } = await send([{ [manifest]: history(row), [main]: damaged }]);
  expect((await run(sessionId)).at(-1)).toMatchObject({ photos: 0, errorCount: 1 });
});

it('reports a bad main file next to a saved one and retains only the saved media', async () => {
  const { sessionId } = await send([{
    [manifest]: history(row, row), [main]: photo, [main.replace(id, 'other')]: 'broken',
  }]);
  const end = (await run(sessionId)).at(-1);
  expect(end).toMatchObject({ total: 2, processed: 2, photos: 1, errorCount: 1 });
  expect(Object.keys(await files(sessionId))).toHaveLength(1);
});

it('tries the secondary link if an expired direct link returns an HTML login page', async () => {
  const direct = 'https://example.invalid/d?id=secret';
  vi.mocked(fetch).mockResolvedValueOnce(new Response('<html>expired</html>', { headers: { 'Content-Type': 'text/html' } }))
    .mockResolvedValueOnce(new Response(new Uint8Array(photo)));
  const { sessionId } = await send([{ [manifest]: history({ ...linked, 'Media Download Url': direct }) }]);
  const events = await run(sessionId);
  expect(events.at(-1)).toMatchObject({ photos: 1, errorCount: 0 });
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(JSON.stringify(events)).not.toContain('secret');
  expect(Object.keys(await files(sessionId))).toHaveLength(1);
});

it('retains the caption warning if a browser reconnects before it received the first progress count', async () => {
  const { sessionId } = await send([{ [manifest]: history(linked), [main]: photo, [overlay]: 'broken' }]);
  const original = (await run(sessionId)).at(-1);
  expect(original.warningCount).toBe(1);
  expect((await run(sessionId, '&offset=0')).at(-1)).toEqual(original);
});

it('finishes early from the files on disk and resumes even if a client sends the wrong offset', async () => {
  const { sessionId } = await send([{
    [manifest]: history(row, row), [main]: photo, [main.replace(id, 'next')]: photo,
  }]);
  await run(sessionId, '&limit=1');
  const partial = (await run(sessionId, '&summary=true')).at(-1);
  expect(partial).toMatchObject({ photos: 1, total: 2, processed: 1 });
  expect(Object.keys(await files(sessionId))).toHaveLength(1);
  const final = (await run(sessionId, '&offset=2')).at(-1);
  expect(final).toMatchObject({ photos: 2, total: 2, processed: 2 });
  expect(Object.keys(await files(sessionId))).toHaveLength(2);
});

it('distinguishes a blocked local folder from a failed export even after reconnect', async () => {
  const { sessionId } = await send([{ [manifest]: history(row), [main]: photo }]);
  await writeFile(path.join(tmp, 'memories_output'), 'unrelated file');
  const cwd = vi.spyOn(process, 'cwd').mockReturnValue(tmp);
  try {
    const done = (await run(sessionId, '&saveLocal=true')).at(-1);
    expect(done).toMatchObject({ photos: 1, localFailures: 1, warningCount: 1, errorCount: 0 });
    expect((await run(sessionId, '&saveLocal=true&summary=true')).at(-1)).toEqual(done);
    expect(Object.keys(await files(sessionId))).toHaveLength(1);
  } finally {
    cwd.mockRestore();
  }
});

it('retains captions near the edge of a layer with a different aspect ratio', async () => {
  const strip = await sharp({ create: { width: 48, height: 12, channels: 4, background: 'red' } }).png().toBuffer();
  const layer = await sharp({ create: {
    width: 48, height: 96, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 },
  } }).composite([{ input: strip, top: 84, left: 0 }]).png().toBuffer();
  const { sessionId } = await send([{ [manifest]: history(row), [main]: photo, [overlay]: layer }]);
  await run(sessionId);
  const pixels = await sharp(Object.values(await files(sessionId))[0]).raw().toBuffer();
  expect(pixels[2]).toBeGreaterThan(220);
  expect(pixels[(60 * 48 + 24) * 3]).toBeGreaterThan(220);
});

it('accepts standalone HTML and opens a legacy single-memory ZIP returned by a link', async () => {
  const html = '<tr><td>' + row.Date + '</td><td>Video</td><td></td></tr>' +
    '<tr><td>' + row.Date + '</td><td>Image</td><td></td><td>' +
    '<a onclick="downloadMemories(\'https://example.invalid/?x=1&amp;mid=old\')">Save</a></td></tr>';
  const res = await upload(new NextRequest(base + 'upload', {
    method: 'POST', body: html, headers: { 'content-type': 'text/html' },
  }));
  const { sessionId } = await res.json();
  const analysis = await analyze(new Request(base + 'analyze', { method: 'POST', body: JSON.stringify({ sessionId }) }));
  expect(await analysis.json()).toMatchObject({ totalMemories: 1, remote: 1 });
  const zip = archiver('zip');
  const bytes = buffer(zip);
  zip.append(sticker, { name: 'overlay.png' });
  zip.append(photo, { name: 'main.jpg' });
  await zip.finalize();
  vi.mocked(fetch).mockResolvedValueOnce(new Response(new Uint8Array(await bytes)));
  expect((await run(sessionId)).at(-1)).toMatchObject({ photos: 1, warningCount: 0 });
  expect(fetch).toHaveBeenCalledWith('https://example.invalid/?x=1&mid=old', expect.objectContaining({
    headers: expect.objectContaining({ 'X-Snap-Route-Tag': 'mem-dmd' }),
  }));
  const pixels = await sharp(Object.values(await files(sessionId))[0]).raw().toBuffer();
  expect(pixels[0]).toBeGreaterThan(220);
});

it('rejects conflicting parts but accepts a duplicate copy of the same ZIP', async () => {
  const part = { [main]: photo, [manifest]: history(linked) };
  expect(await send([part, part])).toMatchObject({ totalMemories: 1, remote: 0 });
  expect(await send([part, { [main]: sticker }])).toMatchObject({ status: 400 });
});

it('does not count a placeholder for an expired link as recoverable', async () => {
  expect((await send([{ [manifest]: history({ ...row, 'Download Link': 'N/A' }) }])).status).toBe(400);
});

it('saves desktop copies only to the native selection, even across repeat restores', async () => {
  const { sessionId } = await send([{ [manifest]: history(row), [main]: photo }]);
  vi.stubEnv('IWANT_DESKTOP_TOKEN', 'private');
  vi.stubEnv('PORT', '58001');
  const root = path.join(tmp, 'exportsnaps', sessionId);
  const selected = path.join(tmp, 'Vacation Ω');
  const other = path.join(tmp, 'other');
  const start = () => processFiles(new NextRequest(
    base + 'process?sessionId=' + sessionId + '&saveLocal=true&destination=' + encodeURIComponent(other),
    { headers: { host: '127.0.0.1:58001', cookie: 'iwant=private' } },
  ));
  expect((await start()).status).toBe(409);
  await writeFile(path.join(root, 'destination'), '../elsewhere');
  expect((await start()).status).toBe(409);
  await mkdir(selected);
  const filename = '2024-03-16_01-15-00.jpg';
  await writeFile(path.join(selected, filename), 'original');
  await writeFile(path.join(root, 'destination'), selected);
  for (let i = 0; i < 2; i++) {
    expect(await (await start()).text()).toContain('"localFailures":0');
  }
  expect((await readdir(selected)).sort()).toEqual(['2024-03-16_01-15-00-1.jpg', filename]);
  expect(await readFile(path.join(selected, filename), 'utf8')).toBe('original');
  expect(await readFile(path.join(selected, '2024-03-16_01-15-00-1.jpg')))
    .toEqual(await readFile(path.join(root, 'processed', filename)));
  await expect(readdir(other)).rejects.toHaveProperty('code', 'ENOENT');
});
