import type { MemoryEntry } from './history';
import type { Media } from './zip';

type FileInfo = Pick<Media, 'id' | 'time' | 'day' | 'video' | 'exactTimes'>;
const kind = (file: FileInfo) => file.video ? 'Video' : 'Image';
const linked = (row: MemoryEntry) => !!(row['Media Download Url'] || row['Download Link']);
const second = (time: number) => Math.floor(time / 1000);

export function matchMedia(rows: MemoryEntry[], media: Map<string, FileInfo>) {
  const remaining = new Map(media);
  const matches = new Map<number, string>();
  for (const [index, row] of rows.entries()) {
    const file = row.id && remaining.get(row.id);
    if (file && kind(file) === row['Media Type']) {
      matches.set(index, file.id);
      remaining.delete(file.id);
    }
  }

  // Only widen a pair of seconds when a DOS-only file could actually
  // compete for those rows. Extended timestamps distinguish adjacent snaps.
  const pair = (type: string, time: number) => type + '/' + Math.floor(time / 2000);
  const coarse = new Set<string>();
  for (const file of remaining.values()) {
    if (!file.exactTimes) coarse.add(pair(kind(file), file.time));
  }
  type Group = { time: number; files: Set<FileInfo>; indices: number[] };
  const groups = new Map<string, Group>();
  const slot = (type: string, time: number) =>
    coarse.has(pair(type, time)) ? Math.floor(time / 2000) * 2 : second(time);
  for (const file of remaining.values()) {
    for (const time of file.exactTimes ?? [file.time]) {
      const stamp = slot(kind(file), time);
      const key = kind(file) + '/' + stamp;
      if (!groups.has(key)) groups.set(key, { time: stamp, files: new Set(), indices: [] });
      groups.get(key)!.files.add(file);
    }
  }
  for (const [index, row] of rows.entries()) {
    if (row.id) continue;
    const type = row['Media Type'];
    groups.get(type + '/' + slot(type, Date.parse(row.Date)))?.indices.push(index);
  }

  // Process a repeated ID at its earliest unambiguous time, independent of
  // upload order. Separate files with identical metadata still get one row each.
  const repeats = new Set<number>();
  for (const { files, indices } of [...groups.values()].sort((a, b) => a.time - b.time)) {
    if (indices.length < files.size) continue;
    const first = rows[indices[0]];
    const stamp = Date.parse(first.Date);
    if (indices.some(i => rows[i].Location !== first.Location || Date.parse(rows[i].Date) !== stamp)) continue;
    // Never collapse a separate download. An extra anonymous row is safe
    // for tagging only when every candidate supplies the same metadata.
    if (indices.length > files.size && indices.some(i => linked(rows[i]))) continue;
    const ordered = [...files].sort((a, b) => a.id.localeCompare(b.id));
    if (coarse.has(pair(first['Media Type'], stamp)) &&
        ordered.some(f => f.exactTimes && ![...f.exactTimes].some(t => second(t) === second(stamp)))) continue;
    for (const [i, index] of indices.entries()) {
      const file = ordered[i];
      if (file && remaining.delete(file.id)) matches.set(index, file.id);
      else if (!linked(rows[index])) repeats.add(index);
    }
  }

  const memories: MemoryEntry[] = [];
  let missing = 0;
  let remote = 0;
  for (const [index, row] of rows.entries()) {
    if (repeats.has(index)) continue;
    const localId = matches.get(index);
    if (localId) memories.push({ ...row, localId });
    else if (linked(row)) {
      memories.push(row);
      remote++;
    } else {
      missing++;
    }
  }
  // Always recover a recognizable main file. Leave its embedded metadata
  // alone if the history does not identify it uniquely.
  for (const file of remaining.values()) {
    const time = new Date(file.time).toISOString();
    memories.push({
      'Media Type': kind(file),
      Date: time.startsWith(file.day) ? time : file.day,
      localId: file.id,
      unverified: true,
    });
  }
  return { memories, missing, remote, unverified: remaining.size, repeated: repeats.size };
}
