import { isDownloadUrl } from './downloader';
import { extractIdFromUrl } from './utils';

export interface MemoryEntry {
  Date: string;
  'Media Type': 'Image' | 'Video';
  Location?: string;
  'Download Link'?: string;
  'Media Download Url'?: string;
  'Download Request Body'?: string | Record<string, unknown>;
  Headers?: Record<string, string>;
  id?: string;
  localId?: string;
  // Keep the file even if its time or location cannot be determined safely.
  unverified?: boolean;
}

function text(value: unknown) {
  return typeof value === 'string' ? value.trim() || undefined : undefined;
}

function parseRow(raw: unknown): MemoryEntry | undefined {
  if (!raw || typeof raw !== 'object') return;
  const item = raw as Record<string, unknown>;
  const date = text(item.Date);
  const type = text(item['Media Type']);
  if (!date || !Number.isFinite(Date.parse(date)) || !type || !/^(image|photo|video)$/i.test(type)) return;
  const link = text(item['Download Link']);
  const media = text(item['Media Download Url']);
  const id = text(item['Media ID']) || text(item['Media Id']) || text(item.mid)
    || extractIdFromUrl(link) || extractIdFromUrl(media);
  return {
    Date: date,
    'Media Type': /^video$/i.test(type) ? 'Video' : 'Image',
    Location: text(item.Location),
    'Download Link': isDownloadUrl(link) ? link : undefined,
    'Media Download Url': isDownloadUrl(media) ? media : undefined,
    'Download Request Body': item['Download Request Body'] as MemoryEntry['Download Request Body'],
    Headers: item.Headers as MemoryEntry['Headers'],
    id: id?.toLowerCase(),
  };
}

function decode(value: string) {
  return value.replace(/&(?:quot|#34);/gi, '"').replace(/&(?:apos|#39|#x27);/gi, "'")
    .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').trim();
}

// Read only table cells. Newer history pages don't include download buttons.
function htmlRows(html: string) {
  const rows: Record<string, string | Record<string, string>>[] = [];
  for (const [, body] of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = Array.from(body.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi), m => decode(m[1].replace(/<[^>]*>/g, '')));
    if (cells.length < 2 || /^date$/i.test(cells[0])) continue;
    const action = decode(body);
    const link = action.match(/downloadMemories\(\s*['"]([^'"]+)['"]/i)?.[1]
      || action.match(/href\s*=\s*['"](https?:\/\/[^'"]+)['"]/i)?.[1];
    rows.push({
      Date: cells[0], 'Media Type': cells[1], Location: cells[2] || '',
      ...(link && { 'Download Link': link, Headers: { 'X-Snap-Route-Tag': 'mem-dmd' } }),
    });
  }
  return rows;
}

export function parseHistory(raw: unknown, html = false) {
  let values: unknown[] = [];
  if (html && typeof raw === 'string') values = htmlRows(raw);
  else if (Array.isArray(raw)) values = raw;
  else if (raw && typeof raw === 'object') {
    const data = raw as Record<string, unknown>;
    values = Array.isArray(data['Saved Media']) ? data['Saved Media']
      : Object.values(data).find((v): v is unknown[] => Array.isArray(v) && v.some(parseRow)) ?? [];
  }
  const rows = values.map(parseRow).filter((row): row is MemoryEntry => !!row);
  return { rows, rejected: values.length - rows.length };
}

function stamp(row: MemoryEntry) {
  return row['Media Type'] + '/' + Date.parse(row.Date);
}

// Two manifests can overlap without either being complete. IDs are stable.
// For anonymous rows consume at most one entry from each *earlier* list so
// two snaps taken in the same second within a list never collapse into one.
export function reconcile(histories: MemoryEntry[][]) {
  const records: MemoryEntry[] = [];
  const ids = new Map<string, MemoryEntry>();
  for (const history of histories) {
    const incoming = new Map<string, number>();
    for (const row of history) {
      const key = stamp(row);
      incoming.set(key, (incoming.get(key) || 0) + 1);
    }
    const earlier = new Map<string, MemoryEntry[]>();
    for (const row of records) {
      const key = stamp(row);
      if (!earlier.has(key)) earlier.set(key, []);
      earlier.get(key)!.push(row);
    }
    const consumed = new Set<MemoryEntry>();
    for (const row of history) {
      const known = row.id && ids.get(row.id);
      const key = stamp(row);
      const candidates = earlier.get(key);
      // Neither table order nor the presence of a link identifies two
      // different photos taken at the same time. Never transfer a location
      // between ambiguous rows.
      const unique = candidates?.length === 1 && incoming.get(key) === 1;
      const previous = known || candidates?.find(other =>
        !consumed.has(other) && (!other.id || !row.id) &&
        (row.Location === other.Location || (unique && (!row.Location || !other.Location))));
      if (!previous) {
        const record = { ...row };
        records.push(record);
        if (record.id) ids.set(record.id, record);
        continue;
      }
      consumed.add(previous);
      if (row.id) {
        previous.id = row.id;
        ids.set(row.id, previous);
      }
      previous.Location ||= row.Location;
      if (!previous['Download Link'] && row['Download Link']) {
        previous['Download Link'] = row['Download Link'];
        previous.Headers ||= row.Headers;
        previous['Download Request Body'] ||= row['Download Request Body'];
      }
      previous['Media Download Url'] ||= row['Media Download Url'];
    }
  }
  return records;
}
