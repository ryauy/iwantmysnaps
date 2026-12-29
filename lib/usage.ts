import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { version } from '../package.json';

// Never pass a file, session identifier, path, URL or error to the collector.
export function range(count: number) {
  if (count === 0) return '0';
  if (count < 10) return '1-9';
  if (count < 100) return '10-99';
  if (count < 1000) return '100-999';
  return count < 10000 ? '1000-9999' : '10000+';
}

interface Run {
  session: string; // Local, in memory only
  id: string;
  zip?: { recovered: number; total: number };
  first?: number;
  finished?: boolean;
}

export class Usage {
  private run?: Run;
  private sending = false;
  private readonly file: string;

  constructor(private directory: string, private url: string, private platform: 'mac' | 'windows') {
    this.file = path.join(directory, 'usage.sqlite');
  }

  // Even if a second copy of the app opens, only one can claim the first save.
  // Delivery never waits on the network inside a transaction.
  private transaction<T>(fn: (db: DatabaseSync) => T, create = false): T | undefined {
    if (!create && !existsSync(this.file)) return;
    if (create) mkdirSync(this.directory, { recursive: true, mode: 0o700 });
    const { DatabaseSync } = process.getBuiltinModule('node:sqlite') as typeof import('node:sqlite');
    const db = new DatabaseSync(this.file);
    try {
      db.exec('PRAGMA busy_timeout=100; BEGIN IMMEDIATE');
      if (create) db.exec(`
        CREATE TABLE IF NOT EXISTS flags (key TEXT PRIMARY KEY);
        CREATE TABLE IF NOT EXISTS outbox (
          id TEXT PRIMARY KEY, result TEXT, bucket TEXT, first INTEGER,
          revision INTEGER, version TEXT, created INTEGER DEFAULT (unixepoch())
        )`);
      const value = fn(db);
      db.exec('COMMIT');
      return value;
    } finally {
      db.close();
    }
  }

  opened() {
    try {
      this.transaction(db => {
        if (db.prepare("INSERT OR IGNORE INTO flags VALUES ('opened')").run().changes) {
          db.prepare("INSERT INTO outbox (id,result,bucket,first,revision,version) VALUES (?, 'opened','0',0,0,?)")
            .run(randomUUID(), version);
        }
      }, true);
    } catch { /* Reporting must never prevent startup. */ }
  }

  begin(session: string, testMode: boolean) {
    if (this.run?.session === session) return;
    this.run = testMode ? undefined : { session, id: randomUUID() };
  }

  // Only completed folder copies count here. A ZIP is counted by savedZip
  // after the native file dialog has successfully written the final file.
  finish(session: string, total: number, processed: number, recovered: number, inFolder: number | null) {
    const run = this.run;
    if (!run || run.session !== session || run.finished || !processed) return;
    run.finished = true;
    if (recovered > (inFolder ?? 0)) run.zip = { recovered, total };
    if (inFolder === null && recovered) return;
    this.record(run, total, inFolder ?? 0, 0);
  }

  savedZip(session: string) {
    const run = this.run;
    if (!run?.zip || run.session !== session) return;
    const { recovered, total } = run.zip;
    run.zip = undefined;
    this.record(run, total, recovered, 1);
  }

  private record(run: Run, total: number, saved: number, revision: number) {
    const result = !saved ? 'failed' : saved < total ? 'partial' : 'complete';
    try {
      this.transaction(db => {
        if (saved && run.first === undefined) {
          run.first = Number(db.prepare("INSERT OR IGNORE INTO flags VALUES ('saved')").run().changes);
        }
        db.prepare('INSERT OR REPLACE INTO outbox (id,result,bucket,first,revision,version) VALUES (?,?,?,?,?,?)')
          .run(run.id, result, range(saved), run.first ?? 0, revision, version);
        db.exec("DELETE FROM outbox WHERE rowid IN (SELECT rowid FROM outbox ORDER BY first DESC, result='opened' DESC, rowid DESC LIMIT -1 OFFSET 32)");
      });
    } catch { /* A full disk must not turn a successful restore into an error. */ }
  }

  async flush() {
    if (this.sending) return;
    this.sending = true;
    try {
      for (let i = 0; i < 32; ++i) {
        const next = this.transaction(db => {
          db.exec('DELETE FROM outbox WHERE created < unixepoch() - 604800');
          return db.prepare("SELECT id, result, bucket, first, revision, version FROM outbox ORDER BY rowid LIMIT 1").get();
        });
        if (!next) break;
        const response = await fetch(this.url, {
          method: 'POST', credentials: 'omit', redirect: 'error', cache: 'no-store',
          headers: { 'Content-Type': 'application/json', 'User-Agent': 'iwantmysnaps' },
          signal: AbortSignal.timeout(3500),
          body: JSON.stringify({ ...next, platform: this.platform }),
        });
        if (response.status !== 204 && response.status !== 400) break;
        // A ZIP may have replaced an in-flight partial result.
        this.transaction(db => db.prepare('DELETE FROM outbox WHERE id=? AND revision=?').run(next.id, next.revision));
      }
    } catch { /* Retry on a later launch or save, never on a timer. */ }
    finally { this.sending = false; }
  }
}

// Next can evaluate the two routes in separate bundles in the same local server.
const runtime = globalThis as typeof globalThis & { snapUsage?: Usage };
export function desktopUsage() {
  const url = process.env.IWANT_STATS_URL;
  const dir = process.env.IWANT_STATS_DIR;
  if (!process.env.IWANT_DESKTOP_TOKEN || !url || !dir || !path.isAbsolute(dir)) return;
  if (process.platform !== 'darwin' && process.platform !== 'win32') return;
  return runtime.snapUsage ??= new Usage(dir, url, process.platform === 'darwin' ? 'mac' : 'windows');
}
