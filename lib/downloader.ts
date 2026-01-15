import fs from 'fs-extra';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';

function isSafeUrl(urlStr: string): boolean {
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

export async function downloadFile(url: string, destPath: string, method: string = 'GET', body?: string | Record<string, unknown>, headers?: Record<string, string>): Promise<void> {
  if (!isSafeUrl(url)) {
    throw new Error('Invalid or unsafe URL');
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 30000); // 30s connection timeout

  try {
    const options: RequestInit = {
      method,
      headers: headers || {},
      signal: controller.signal,
    };

    if (method === 'POST' && body) {
      options.body = typeof body === 'string' ? body : JSON.stringify(body);
      if (!options.headers) options.headers = {};
      (options.headers as Record<string, string>)['Content-Type'] = 'application/x-www-form-urlencoded'; 
    }

    const response = await fetch(url, options);
    clearTimeout(timeoutId);

    if (!response.ok) {
      throw new Error(`Failed to download ${url}: ${response.status} ${response.statusText}`);
    }

    if (!response.body) {
      throw new Error(`No body in response from ${url}`);
    }

    const fileStream = fs.createWriteStream(destPath);
    
    // @ts-expect-error - Readable.fromWeb is available in Node 18+ (which Next.js uses)
    await pipeline(Readable.fromWeb(response.body), fileStream);
  } catch (error) {
    clearTimeout(timeoutId);
    throw error;
  }
}
