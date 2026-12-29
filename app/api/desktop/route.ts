
import { createHash } from 'node:crypto';

// The native process verifies its child owns this port before sending the cookie.
export function GET() {
  const token = process.env.IWANT_DESKTOP_TOKEN;
  if (!token) return new Response(null, { status: 404 });
  return new Response(createHash('sha256').update(token).digest('hex'), {
    headers: { 'Cache-Control': 'no-store' },
  });
}
