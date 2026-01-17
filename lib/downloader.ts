import fs from 'fs-extra';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { config } from './config';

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

export async function downloadFile(url: string, destPath: string, method: string = 'GET', body?: string | Record<string, unknown>, headers?: Record<string, string>, signal?: AbortSignal): Promise<void> {
  if (!url || typeof url !== 'string') {
    throw new Error('URL must be a non-empty string');
  }

  if (!isSafeUrl(url)) {
    throw new Error(`Invalid or unsafe URL: ${url}`);
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), config.downloadTimeoutMs);
  
  if (signal) {
    if (signal.aborted) {
        clearTimeout(timeoutId);
        throw new Error('Aborted');
    }
    signal.addEventListener('abort', () => {
        controller.abort();
    }, { once: true });
  }

  try {
    // add default headers for snapchat api requests
    const defaultHeaders: Record<string, string> = {
      'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 14_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Snapchat/10.0.0',
    };
    
    const options: RequestInit = {
      method,
      headers: { ...defaultHeaders, ...(headers || {}) },
      signal: controller.signal,
    };

    if (method === 'POST' && body) {
      options.body = typeof body === 'string' ? body : JSON.stringify(body);
      if (!options.headers) options.headers = {};
      (options.headers as Record<string, string>)['Content-Type'] = 'application/x-www-form-urlencoded'; 
    }

    let response: Response;
    try {
      response = await fetch(url, options);
    } catch (e) {
      clearTimeout(timeoutId);
      if (e instanceof Error && e.name === 'AbortError') {
        if (signal?.aborted) {
            throw new Error('Aborted');
        }
        throw new Error(`Download timeout after ${config.downloadTimeoutMs / 1000}s: ${url}`);
      }
      throw new Error(`Network error downloading ${url}: ${e instanceof Error ? e.message : String(e)}`);
    }
    clearTimeout(timeoutId);

    if (!response.ok) {
      if (response.status === 429) {
          throw new Error(`HTTP 429 Too Many Requests: ${url}`);
      }
      throw new Error(`HTTP ${response.status} ${response.statusText}: ${url}`);
    }

    if (!response.body) {
      throw new Error(`Empty response body from ${url}`);
    }

    const fileStream = fs.createWriteStream(destPath);
    
    // @ts-expect-error - Readable.fromWeb is available in Node 18+ (which Next.js uses)
    await pipeline(Readable.fromWeb(response.body), fileStream);
  } catch (error) {
    clearTimeout(timeoutId);
    // cleanup partial download on error
    try {
      await fs.remove(destPath);
    } catch {
      // ignore cleanup errors
    }
    throw error;
  }
}
