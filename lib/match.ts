import type { MemoryEntry } from './history';
import type { Media } from './zip';

type FileInfo = Pick<Media, 'id' | 'time' | 'day' | 'video'>;
const kind = (file: FileInfo) => file.video ? 'Video' : 'Image';

// ZIP DOS timestamps record pairs of seconds. Do not choose between nearby
// photos by archive order, by the date alone, or by the order of JSON rows.
const bucket = (type: string, time: number) => type + '/' + Math.floor(time / 2000);

export function matchMedia(rows: MemoryEntry[], media: Map<string, FileInfo>) {
  const remaining = new Map(media);
  const matches = new Map<MemoryEntry, string>();
  for (const row of rows) {
    const file = row.id && remaining.get(row.id);
    if (file && kind(file) === row['Media Type']) {
      matches.set(row, file.id);
      remaining.delete(file.id);
    }
  }

  const groups = new Map<string, MemoryEntry[]>();
  for (const row of rows) {
    if (row.id) continue;
    const key = bucket(row['Media Type'], Date.parse(row.Date));
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(row);
  }
  const candidates = new Map<string, FileInfo[]>();
  for (const file of remaining.values()) {
    const key = bucket(kind(file), file.time);
    if (!candidates.has(key)) candidates.set(key, []);
    candidates.get(key)!.push(file);
  }
  for (const [key, files] of candidates) {
    const group = groups.get(key);
    if (!group || group.length !== files.length) continue;
    const first = group[0];
    if (group.some(row => row.Location !== first.Location || Date.parse(row.Date) !== Date.parse(first.Date))) continue;
    for (const [i, file] of files.entries()) {
      matches.set(group[i], file.id);
      remaining.delete(file.id);
    }
  }

  const memories: MemoryEntry[] = [];
  let missing = 0;
  let remote = 0;
  for (const row of rows) {
    const localId = matches.get(row);
    if (localId) memories.push({ ...row, localId });
    else if (row['Media Download Url'] || row['Download Link']) {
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
  return { memories, missing, remote, unverified: remaining.size };
}
