import pLimit from 'p-limit';

// limit concurrency to 5 downloads at a time to avoid rate limiting or network congestion
const limit = pLimit(5);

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
