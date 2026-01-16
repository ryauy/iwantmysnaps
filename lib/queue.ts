import pLimit from 'p-limit';
import { config } from './config';

// limit concurrency to avoid rate limiting or network congestion
const limit = pLimit(config.concurrency);

export function runInQueue<T>(fn: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  if (signal?.aborted) {
    return Promise.reject(new Error('Aborted'));
  }
  return limit(async () => {
    if (signal?.aborted) {
        throw new Error('Aborted');
    }
    return fn();
  });
}
