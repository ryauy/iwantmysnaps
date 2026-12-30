import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { crc32 } from 'node:zlib';
import yauzl from 'yauzl';
import { config } from './config';

export interface Member {
  zip: yauzl.ZipFile;
  entry: yauzl.Entry;
}

export interface Media {
  id: string;
  day: string;
  time: number;
  // The same media ID can be included again on a different day.
  exactTimes?: Set<number>;
  video: boolean;
  main: Member;
  overlay?: Member;
}

// yauzl prefers extended modification times. A plain DOS entry has a
// two-second clock, even when its value happens to be an exact second.
function hasExtendedTime(entry: yauzl.Entry) {
  return entry.extraFields.some(({ id, data }) =>
    (id === 0x5455 && data.length >= 5 && (data[0] & 1) !== 0) ||
    (id === 0x000a && data.length === 32 && data.readUInt16LE(4) === 1 && data.readUInt16LE(6) === 24));
}

export async function isZipFile(filePath: string): Promise<boolean> {
  const fd = await fs.promises.open(filePath, 'r');
  try {
    const magic = Buffer.alloc(4);
    await fd.read(magic, 0, 4, 0);
    return magic.readUInt32LE() === 0x04034b50;
  } finally {
    await fd.close();
  }
}

// yauzl checks the decompressed size, but not the checksum of the contents.
async function* verifiedBytes({ zip, entry }: Member) {
  let checksum = 0;
  const stream = await zip.openReadStreamPromise(entry);
  for await (const chunk of stream) {
    checksum = crc32(chunk, checksum);
    yield chunk as Buffer;
  }
  if (checksum !== entry.crc32) throw new Error('Damaged ZIP entry. Download the original ZIP again.');
}

export async function readHistory(member: Member): Promise<string> {
  if (member.entry.uncompressedSize > config.maxHistorySize) throw new Error('History file exceeds 128 MB.');
  const chunks: Buffer[] = [];
  for await (const bytes of verifiedBytes(member)) chunks.push(bytes);
  return Buffer.concat(chunks).toString('utf8');
}

export function extractEntry(member: Member, destination: string, signal?: AbortSignal) {
  return pipeline(verifiedBytes(member), fs.createWriteStream(destination), { signal });
}

// Snapchat can put a main file and its sticker in different parts. Keep the
// owning ZIP with each entry and never extract to an archive-supplied path.
export async function openExport(dir: string) {
  const sources = (await fs.promises.readdir(dir)).filter(name => name.endsWith('.zip')).sort();
  const archives: yauzl.ZipFile[] = [];
  const histories: Member[] = [];
  const media = new Map<string, Media>();
  const overlays = new Map<string, Member>();
  const close = () => archives.forEach(zip => zip.close());

  try {
    for (const source of sources) {
      const zip = await yauzl.openPromise(path.join(dir, source), { autoClose: false });
      archives.push(zip);
      for await (const entry of zip.eachEntry()) {
        if (entry.fileName.startsWith('__MACOSX/')) continue;
        const name = path.posix.basename(entry.fileName);
        const member = { entry, zip };
        if (/^memories_history\.(json|html)$/i.test(name)) {
          histories.push(member);
          continue;
        }
        const match = name.match(/^(\d{4}-\d\d-\d\d)_([\w-]+)[-_](main|overlay)\.(jpe?g|mp4|mov|m4v|png|webp)$/i);
        if (!match) continue;
        const [, day, rawId, part, ext] = match;
        const id = rawId.toLowerCase();
        const isMain = part.toLowerCase() === 'main';
        const existing = media.get(id);
        const previous = isMain ? existing?.main : overlays.get(id);
        const video = /^(mp4|mov|m4v)$/i.test(ext);
        if (previous && (previous.entry.crc32 !== entry.crc32 ||
            previous.entry.uncompressedSize !== entry.uncompressedSize || (isMain && existing?.video !== video))) {
          throw new Error('Two different files have the same memory ID. Select parts from just one export.');
        }
        if (isMain) {
          const time = entry.getLastModDate({ timezone: 'UTC' }).getTime();
          const exact = hasExtendedTime(entry);
          if (existing) {
            // Prefer a precise timestamp, then the earliest copy regardless
            // of the order in which the ZIPs finished uploading.
            const prefer = exact !== !!existing.exactTimes ? exact : time < existing.time;
            if (exact) (existing.exactTimes ??= new Set()).add(time);
            if (prefer) Object.assign(existing, { day, time, main: member });
          } else {
            media.set(id, { id, day, time, exactTimes: exact ? new Set([time]) : undefined, video, main: member });
          }
        } else if (!previous) {
          overlays.set(id, member);
        }
      }
    }
    for (const item of media.values()) {
      item.overlay = overlays.get(item.id);
      overlays.delete(item.id);
    }
    return { media, histories, orphanCount: overlays.size, parts: archives.length, close };
  } catch (error) {
    close();
    throw error;
  }
}

// A legacy download URL can return a small ZIP instead of the image itself.
export async function extractIndividualZip(zipPath: string, main: string, overlay: string, signal?: AbortSignal) {
  const zip = await yauzl.openPromise(zipPath, { autoClose: false });
  try {
    let original: Member | undefined;
    let layer: Member | undefined;
    for await (const entry of zip.eachEntry()) {
      if (entry.fileName.startsWith('__MACOSX/') || entry.fileName.endsWith('/')) continue;
      const name = path.posix.basename(entry.fileName);
      if (/overlay/i.test(name) || (/\.(png|webp)$/i.test(name) && !/main/i.test(name))) layer = { zip, entry };
      else if (/\.(jpe?g|mp4|mov|m4v|png|webp)$/i.test(name)) original = { zip, entry };
    }
    if (!original) throw new Error('Downloaded ZIP contained no recognized media.');
    await extractEntry(original, main, signal);
    if (!layer) return 'none';
    try {
      await extractEntry(layer, overlay, signal);
      return 'ready';
    } catch (error) {
      if (signal?.aborted) throw error;
      return 'damaged';
    }
  } finally {
    zip.close();
  }
}
