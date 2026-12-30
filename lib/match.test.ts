import { expect, it } from 'vitest';
import type { MemoryEntry } from './history';
import { matchMedia } from './match';

const start = Date.parse('2025-03-14T10:00:00Z');
const row = (seconds: number, location = '12, 34'): MemoryEntry => ({
  Date: new Date(start + seconds * 1000).toISOString(), 'Media Type': 'Image', Location: location,
});
function photo(id: string, seconds: number, precise = true, repeats: number[] = []) {
  const time = start + seconds * 1000;
  return [id, {
    id, time, video: false, day: '2025-03-14',
    exactTimes: precise ? new Set([time, ...repeats.map(s => start + s * 1000)]) : undefined,
  }] as const;
}

it('uses the full ZIP second, independent of history and file order', () => {
  const a = row(0), b = row(1, '56, 78');
  const files = [photo('a', 0), photo('b', 1)];
  for (const input of [files, files.toReversed()]) {
    const result = matchMedia([b, a], new Map(input));
    expect(result.memories).toEqual([{ ...b, localId: 'b' }, { ...a, localId: 'a' }]);
    expect(result).toMatchObject({ missing: 0, unverified: 0 });
  }
});

it('does not assign a precise file to an adjacent second just because DOS would round it', () => {
  expect(matchMedia([row(1)], new Map([photo('a', 0)]))).toMatchObject({ missing: 1, unverified: 1 });
  expect(matchMedia([row(1)], new Map([photo('a', 0, false)]))).toMatchObject({ missing: 0, unverified: 0 });
  const pair = new Map([photo('a', 0, false), photo('b', 0, false)]);
  expect(matchMedia([row(0), row(1)], pair).unverified).toBe(2);
});

it('tags a single file when identical rows agree, but leaves competing locations alone', () => {
  const media = new Map([photo('a', 0)]);
  const same = row(0);
  const result = matchMedia([same, same], media);
  expect(result).toMatchObject({ missing: 0, repeated: 1, unverified: 0 });
  expect(result.memories).toEqual([{ ...row(0), localId: 'a' }]);
  expect(matchMedia([row(0), row(0, '56, 78')], media).memories[0]).toHaveProperty('unverified', true);
  expect(matchMedia([row(0)], new Map([photo('a', 0), photo('b', 0)])).unverified).toBe(2);
});

it('does not let a DOS-only timestamp move a precise photo to the wrong second', () => {
  const mixed = new Map([photo('old', 0, false), photo('new', 1)]);
  const result = matchMedia([row(0), row(0)], mixed);
  expect(result.unverified).toBe(2);
  expect(result.memories.every(m => m.unverified && !m.Location)).toBe(true);
});

it('counts a second dated copy once, even when its later date is listed first', () => {
  const media = new Map([photo('a', 0, true, [86400])]);
  const result = matchMedia([row(86400), row(0), row(60)], media);
  expect(result).toMatchObject({ missing: 1, repeated: 1, unverified: 0 });
  expect(result.memories).toEqual([{ ...row(0), localId: 'a' }]);
});

it('preserves distinct files and downloadable rows sharing a timestamp', () => {
  const same = [row(0), row(0)];
  const pair = matchMedia(same, new Map([photo('b', 0), photo('a', 0)]));
  expect(pair.memories.map(m => m.localId)).toEqual(['a', 'b']);
  const remote = { ...row(0), 'Download Link': 'https://example.invalid/download' };
  expect(matchMedia([row(0), remote], new Map([photo('a', 0)])).remote).toBe(1);
});
