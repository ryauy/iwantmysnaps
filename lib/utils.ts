import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"


export function isValidSessionId(sessionId: string | null | undefined): sessionId is string {
  if (typeof sessionId !== 'string') return false;
  // Validate the entire directory name before joining paths.
  const regex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return regex.test(sessionId);
}

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatSSE(data: unknown): string {
  return `data: ${JSON.stringify(data)}\n\n`;
}

export function extractIdFromUrl(url: string | undefined | null): string | null {
  if (!url) return null;
  // A user ID or a signature in the query string can be shared across
  // otherwise unrelated memories. Only mid identifies a memory there.
  const uuid = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
  try {
    const parsed = new URL(url, 'https://example.invalid');
    return parsed.searchParams.get('mid') || parsed.pathname.match(uuid)?.[0] || null;
  } catch {
    return null;
  }
}

interface DatedItem {
  Date: string;
  'Media Type': string;
  localId?: string;
  unverified?: boolean;
}

export function generateUniqueFilenames(memories: DatedItem[], timezone: string | null): string[] {
  const counts = new Map<string, number>();
  const formatter = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hourCycle: 'h23', timeZone: timezone || 'UTC',
  });
  return memories.map(memory => {
    const ext = memory['Media Type'].toLowerCase().includes('video') ? '.mp4' : '.jpg';
    if (memory.unverified && memory.localId) {
      // Use the day and ID from the ZIP. Do not invent a capture time.
      return memory.Date.slice(0, 10) + '_' + memory.localId + ext;
    }
    const parts = formatter.formatToParts(new Date(memory.Date));
    const part = (type: string) => parts.find(p => p.type === type)!.value;
    const base = [part('year'), part('month'), part('day')].join('-') + '_' +
      [part('hour'), part('minute'), part('second')].join('-');
    const count = counts.get(base) ?? 0;
    counts.set(base, count + 1);
    return base + (count ? '_' + count : '') + ext;
  });
}
