
import { NextRequest } from 'next/server';
import { afterEach, expect, it, vi } from 'vitest';
import { POST as upload } from '@/app/api/upload/route';
import { POST as analyze } from '@/app/api/analyze/route';
import { GET as processFiles } from '@/app/api/process/route';
import { GET as download, HEAD as check } from '@/app/api/download/route';
import { GET as errors } from '@/app/api/errors/route';
import { POST as cleanup } from '@/app/api/cleanup/route';
import { POST as report } from '@/app/api/stats/route';

vi.mock('@/lib/cleanup', () => ({ cleanupOldSessions: vi.fn(), cleanupSession: vi.fn() }));

const host = '127.0.0.1:58080';
const origin = 'http://' + host;
const cookie = 'iwant=private-token';

function request(headers: Record<string, string> = {}) {
  vi.stubEnv('IWANT_DESKTOP_TOKEN', 'private-token');
  vi.stubEnv('PORT', '58080');
  return new NextRequest(origin + '/api/', { headers: { host, ...headers } });
}

afterEach(() => vi.unstubAllEnvs());

it('denies every data route to requests outside the app window', async () => {
  const attempts: Record<string, string>[] = [
    {}, { cookie: 'iwant=old' }, { cookie, origin: 'https://example.org' },
    { cookie, host: 'example.org:58080' }, { cookie: 'other=' + cookie },
  ];
  for (const handler of [upload, analyze, processFiles, download, check, errors, cleanup, report]) {
    for (const headers of attempts) {
      expect((await handler(request(headers))).status).toBe(403);
    }
  }
  expect((await check(request({ cookie, origin }))).status).toBe(400);
  expect((await check(request({ cookie }))).status).toBe(400);
});

it('keeps reporting disabled in web builds and rejects untrusted requests', async () => {
  const publicRequest = new NextRequest('http://localhost/api/stats');
  expect((await report(publicRequest)).status).toBe(403);
  expect((await report(request({ cookie }))).status).toBe(403);
});

it('disables blanket cleanup in the desktop app', async () => {
  const req = request({ cookie, origin });
  vi.spyOn(req, 'json').mockResolvedValue({ cleanupAll: true });
  expect((await cleanup(req)).status).toBe(403);
});
