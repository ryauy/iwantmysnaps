import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"


export function isValidSessionId(sessionId: string | null | undefined): sessionId is string {
  if (!sessionId) return false;
  // UUID v4 regex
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
  try {
    // try to parse as url
    let urlObj: URL;
    try {
        urlObj = new URL(url);
    } catch {
        // if not a full url, might be just the id or relative path
        const match = url.match(/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/);
        return match ? match[0] : null;
    }

    // 1. check 'mid' query param (most common in snapchat exports)
    const mid = urlObj.searchParams.get('mid');
    if (mid) return mid;
    
    // 2. check path for uuid
    const match = url.match(/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/);
    return match ? match[0] : null;
  } catch {
    return null;
  }
}

export function isMemoryVideo(memory: Record<string, unknown>): boolean {
    const type = memory['Media Type'];
    const typeStr = typeof type === 'string' ? type.toLowerCase() : '';
    if (typeStr.includes('video')) return true;

    // Fallback: check download link extension
    const downloadLink = (memory['Media Download Url'] || memory['Download Link']) as string | undefined;
    if (downloadLink && typeof downloadLink === 'string') {
        try {
            const url = new URL(downloadLink);
            const pathname = url.pathname.toLowerCase();
            if (pathname.endsWith('.mp4') || pathname.endsWith('.mov') || pathname.endsWith('.webm')) {
                return true;
            }
        } catch {
            // ignore invalid urls
        }
    }
    return false;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function generateUniqueFilenames(memories: Record<string, any>[], timezone: string | null): string[] {
    const filenames: string[] = [];
    const counts = new Map<string, number>();

    for (const memory of memories) {
        const dateStr = memory['Date'];
        let date = new Date(dateStr);
        if (isNaN(date.getTime())) date = new Date();

        const opts: Intl.DateTimeFormatOptions = {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false,
            timeZone: timezone || 'UTC'
        };
        
        let parts;
        try {
            parts = new Intl.DateTimeFormat('en-CA', opts).formatToParts(date);
        } catch {
            // fallback to utc if timezone is invalid
            parts = new Intl.DateTimeFormat('en-CA', { ...opts, timeZone: 'UTC' }).formatToParts(date);
        }

        const getPart = (type: string) => parts.find(p => p.type === type)?.value || '00';
        
        const y = getPart('year');
        const m = getPart('month');
        const d = getPart('day');
        const h = getPart('hour');
        const min = getPart('minute');
        const s = getPart('second');

        const baseName = `${y}-${m}-${d}_${h}-${min}-${s}`;
        
        let filename = baseName;
        // check purely basename collisions
        if (counts.has(baseName)) {
            const count = counts.get(baseName)! + 1;
            counts.set(baseName, count);
            filename = `${baseName}_${count}`;
        } else {
            counts.set(baseName, 0);
        }

        const isVideo = isMemoryVideo(memory);
        const ext = isVideo ? 'mp4' : 'jpg';
        filenames.push(`${filename}.${ext}`);
    }
    return filenames;
}
