
import { readFile } from 'node:fs/promises';
import path from 'node:path';

// The app uses an ephemeral WebKit cookie store. A browser or another local
// app that finds the listener must not be able to start or read an export.
export function canAccess(request: Request): boolean {
  const token = process.env.IWANT_DESKTOP_TOKEN;
  if (token === undefined) return true;
  const host = '127.0.0.1:' + process.env.PORT;
  const origin = request.headers.get('origin');
  const cookies = (request.headers.get('cookie') || '').split(';');
  return !!token && request.headers.get('host') === host &&
    (origin === null || origin === 'http://' + host) &&
    cookies.some(entry => entry.trim() === 'iwant=' + token);
}

// Only the native folder picker writes this file. Never accept a path via HTTP.
export async function outputFolder(session: string): Promise<string | undefined> {
  if (process.env.IWANT_DESKTOP_TOKEN === undefined) return path.join(process.cwd(), 'memories_output');
  const selected = await readFile(path.join(session, 'destination'), 'utf8').catch(() => '');
  return path.isAbsolute(selected) ? selected : undefined;
}
