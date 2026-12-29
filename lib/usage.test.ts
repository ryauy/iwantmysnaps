import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Usage, range } from './usage';
import { version } from '../package.json';

let root: string;
let prefs: string;
let usage: Usage;
const session = '935d7c17-6666-4c73-9e12-07b592cc1715';
const url = 'https://usage.example.invalid/v1';
const post = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response(null, { status: 204 }));
const events = () => post.mock.calls.map(([, init]) => JSON.parse(String(init.body)));
const reopen = () => new Usage(prefs, url, 'mac');

beforeEach(() => {
  post.mockClear();
  vi.stubGlobal('fetch', post);
  root = mkdtempSync(path.join(tmpdir(), 'usage-'));
  prefs = path.join(root, 'settings');
  usage = reopen();
});

afterEach(() => {
  vi.unstubAllGlobals();
  rmSync(root, { force: true, recursive: true });
});

it('reports the first open once across new sessions, using no stable profile ID', async () => {
  usage.opened();
  usage.opened();
  await usage.flush();
  const next = reopen();
  next.opened();
  await next.flush();
  expect(events()).toHaveLength(1);
  expect(events()[0]).toEqual({
    id: expect.any(String), result: 'opened', platform: 'mac', version, bucket: '0', first: 0, revision: 0,
  });
});

it('counts once per profile, and waits for a real ZIP save before reporting', async () => {
  usage.opened();
  await usage.flush();
  const next = reopen();
  next.opened();
  next.begin(session, false);
  next.finish(session, 321, 321, 321, null);
  next.savedZip('wrong-session');
  await next.flush();
  expect(post).toHaveBeenCalledTimes(1);
  next.savedZip(session);
  next.savedZip(session);
  await next.flush();
  expect(events()).toEqual([
    { id: expect.any(String), result: 'opened', platform: 'mac', version, bucket: '0', first: 0, revision: 0 },
    { id: expect.any(String), result: 'complete', platform: 'mac', version, bucket: '100-999', first: 1, revision: 1 },
  ]);
  expect(events()[0].id).not.toBe(events()[1].id);
  expect(JSON.stringify(events())).not.toContain(session);
  for (const [target, init] of post.mock.calls) {
    expect(target).toBe(url);
    expect(init.redirect).toBe('error');
    expect(init.credentials).toBe('omit');
  }
  next.begin('second', false);
  next.finish('second', 100, 100, 20, 20);
  next.savedZip('second');
  await next.flush();
  expect(events()).toHaveLength(3);
  expect(events()[2]).toMatchObject({ first: 0, result: 'partial', bucket: '10-99' });
});

it('upgrades a partial folder with a saved ZIP without creating two restores', async () => {
  usage.opened();
  usage.begin(session, false);
  usage.finish(session, 20, 20, 20, 7);
  await usage.flush();
  usage.savedZip(session);
  await usage.flush();
  const [, folder, zip] = events();
  expect(folder).toMatchObject({ result: 'partial', bucket: '1-9', first: 1, revision: 0 });
  expect(zip).toMatchObject({ id: folder.id, result: 'complete', bucket: '10-99', first: 1, revision: 1 });
});

it('excludes test mode and early stops, counts terminal failures and ignores stale results', async () => {
  usage.opened();
  usage.begin(session, true);
  usage.finish(session, 10, 10, 10, 10);
  usage.begin('early', false);
  usage.finish('early', 8, 0, 0, 0);
  usage.begin('bad', false);
  usage.finish('bad', 2, 2, 0, 0);
  usage.finish('early', 8, 8, 8, 8);
  usage.begin('stopped', false);
  usage.finish('stopped', 30, 10, 10, 10);
  await usage.flush();
  expect(events().map(e => [e.result, e.first])).toEqual([['opened', 0], ['failed', 0], ['partial', 1]]);
});

it('retries offline with one receipt, drops stale entries and bounds the queue', async () => {
  post.mockRejectedValueOnce(new Error('offline'));
  usage.opened();
  await usage.flush();
  expect(post).toHaveBeenCalledTimes(1);
  const next = reopen();
  next.opened();
  await next.flush();
  expect(events()[1]).toEqual(events()[0]);
  for (let i = 0; i < 40; i++) {
    next.begin(String(i), false);
    next.finish(String(i), 4, 4, 2, 1);
  }
  const db = new DatabaseSync(path.join(prefs, 'usage.sqlite'));
  try {
    expect(db.prepare('SELECT count(*) n FROM outbox').get()?.n).toBe(32);
    db.exec('UPDATE outbox SET created=unixepoch()-610000');
  } finally { db.close(); }
  await next.flush();
  expect(post).toHaveBeenCalledTimes(2);
});

it('keeps the corrected outcome when an older delivery finishes late', async () => {
  usage.opened();
  await usage.flush();
  let release!: (response: Response) => void;
  post.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
  usage.begin(session, false);
  usage.finish(session, 11, 11, 11, 0);
  const flushing = usage.flush();
  usage.savedZip(session);
  release(new Response(null, { status: 204 }));
  await flushing;
  expect(events().map(e => e.result)).toEqual(['opened', 'failed', 'complete']);
  expect(events()[2].id).toBe(events()[1].id);
  expect(events()[2].first).toBe(1);
});

it('never blocks a restore when local storage is inaccessible', () => {
  writeFileSync(prefs, 'occupied');
  expect(() => {
    usage.opened();
    usage.begin(session, false);
    usage.finish(session, 2, 2, 2, 1);
    usage.savedZip(session);
  }).not.toThrow();
  expect(post).not.toHaveBeenCalled();
});

it('uses only broad ranges', () => {
  expect([0, 1, 9, 10, 99, 100, 999, 1000, 9999, 10000, 13075].map(range)).toEqual([
    '0', '1-9', '1-9', '10-99', '10-99', '100-999', '100-999', '1000-9999', '1000-9999', '10000+', '10000+',
  ]);
});
