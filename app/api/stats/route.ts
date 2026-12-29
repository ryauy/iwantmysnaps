import { canAccess } from '@/lib/desktop';
import { desktopUsage } from '@/lib/usage';
import { isValidSessionId } from '@/lib/utils';

export async function POST(request: Request) {
  if (!process.env.IWANT_DESKTOP_TOKEN || !canAccess(request) ||
      request.headers.get('origin') !== 'http://127.0.0.1:' + process.env.PORT ||
      request.headers.get('content-type') !== 'application/json') return new Response(null, { status: 403 });
  const stats = desktopUsage();
  if (!stats) return new Response(null, { status: 404 });
  const body = await request.json().catch(() => null);
  if (!body || Object.keys(body).length !== 1) return new Response(null, { status: 400 });
  if (body.opened === true) stats.opened();
  else if (isValidSessionId(body.savedZip)) stats.savedZip(body.savedZip);
  else return new Response(null, { status: 400 });
  void stats.flush();
  return new Response(null, { status: 204 });
}
