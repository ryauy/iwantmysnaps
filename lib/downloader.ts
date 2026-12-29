import fs from 'fs-extra';
import { Readable } from 'node:stream';
import type { ReadableStream } from 'node:stream/web';
import { pipeline } from 'stream/promises';
import { config } from './config';

export function isDownloadUrl(urlStr?: string): urlStr is string {
  if (!urlStr) return false;
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const hostname = parsed.hostname;
    // Block localhost/loopback
    if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]') return false;
    // Block private IP ranges
    if (hostname.startsWith('10.') || hostname.startsWith('192.168.')) return false;
    if (/^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

// Never put a signed link, request body or response text in a progress event.
export async function downloadFile(
  url: string, destPath: string, method = 'GET', body?: string | Record<string, unknown>,
  headers?: Record<string, string>, signal?: AbortSignal,
) {
  if (!isDownloadUrl(url)) throw new Error('Invalid download link.');
  const timeout = AbortSignal.timeout(config.downloadTimeoutMs);
  const abort = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const requestHeaders: Record<string, string> = {
    'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 14_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Snapchat/10.0.0',
    ...headers,
  };
  const options: RequestInit = { method, headers: requestHeaders, signal: abort, cache: 'no-store' };
  if (method === 'POST' && body) {
    options.body = typeof body === 'string' ? body : JSON.stringify(body);
    requestHeaders['Content-Type'] = 'application/x-www-form-urlencoded';
  }

  const failure = () => {
    signal?.throwIfAborted();
    throw new Error(timeout.aborted ? 'Download timed out.' : 'Download failed. Check the connection and download link.');
  };
  const response = await fetch(url, options).catch(failure);
  if (!response.ok || !response.body || /text\/html|application\/json/i.test(response.headers.get('content-type') || '')) {
    await response.body?.cancel().catch(() => {});
    if (response.status === 429) throw new Error('HTTP 429. Try again later with high speed processing off.');
    if (!response.ok) throw new Error('HTTP ' + response.status + '. The download link may have expired.');
    throw new Error('The link did not return media. Request a fresh export.');
  }

  const source = Readable.fromWeb(response.body as ReadableStream<Uint8Array>);
  try {
    await pipeline(source, fs.createWriteStream(destPath, { mode: 0o600 }), { signal: abort });
  } catch {
    await fs.remove(destPath).catch(() => {});
    failure();
  }
}
