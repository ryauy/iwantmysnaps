import fs from 'fs-extra';
import path from 'path';
import os from 'os';
import { finished, type Readable } from 'node:stream';
import { config } from './config';

const CLEANUP_BATCH_SIZE = 10; // process in batches to avoid blocking

// The two Next routes may load separate bundles in the local server.
// Count each stream so cancelling one download cannot unlock another.
const runtime = globalThis as typeof globalThis & { memoryDownloads?: Map<Readable, string> };
const downloads = runtime.memoryDownloads ??= new Map<Readable, string>();

export function trackDownload(sessionId: string, stream: Readable) {
  downloads.set(stream, sessionId);
  finished(stream, { writable: false }, () => { downloads.delete(stream); });
}

export function isDownloading(sessionId: string) {
  return Array.from(downloads.values()).includes(sessionId);
}

interface CleanupStats {
  deleted: number;
  failed: number;
  totalSize: number;
}

/**
 * Clean up old session directories that are older than the max age
 * Safe to call periodically - won't delete active sessions
 * Sessions older than the configured max age are cleaned up (for abandoned/incomplete sessions)
 */
export async function cleanupOldSessions(maxAgeMs: number = config.sessionMaxAgeMs): Promise<CleanupStats> {
  const stats: CleanupStats = {
    deleted: 0,
    failed: 0,
    totalSize: 0,
  };

  try {
    const exportsnapsDir = path.join(os.tmpdir(), 'exportsnaps');
    
    // ensure directory exists before trying to read it
    if (!await fs.pathExists(exportsnapsDir)) {
      return stats;
    }

    const entries = await fs.readdir(exportsnapsDir);
    const now = Date.now();

    // process in batches to avoid blocking
    for (let i = 0; i < entries.length; i += CLEANUP_BATCH_SIZE) {
      const batch = entries.slice(i, i + CLEANUP_BATCH_SIZE);
      
      await Promise.all(
        batch.map(async (entry) => {
          const sessionPath = path.join(exportsnapsDir, entry);
          
          try {
            // validate it's a directory and looks like a UUID
            const stat = await fs.stat(sessionPath);
            if (!stat.isDirectory()) {
              return;
            }

            // validate session ID format (basic UUID check)
            if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(entry)) {
              return; // skip non-session directories
            }

            // check if session is old enough to delete
            // if maxAgeMs is 0, clean all sessions
            if (maxAgeMs > 0) {
              const age = now - stat.mtimeMs;
              if (age < maxAgeMs) {
                return; // session is still fresh
              }
            }

            // calculate size before deletion
            const size = await getDirectorySize(sessionPath);
            
            // attempt to delete
            if (isDownloading(entry)) return;
            await fs.remove(sessionPath);
            
            stats.deleted++;
            stats.totalSize += size;
          } catch (error) {
            // log but don't fail - might be locked or in use
            console.warn(`Failed to cleanup session ${entry}:`, error instanceof Error ? error.message : String(error));
            stats.failed++;
          }
        })
      );
    }
  } catch (error) {
    // don't throw - cleanup failures shouldn't break the app
    console.error('Cleanup error:', error instanceof Error ? error.message : String(error));
  }

  return stats;
}

/**
 * Get total size of a directory recursively
 */
async function getDirectorySize(dirPath: string): Promise<number> {
  let totalSize = 0;
  
  try {
    const entries = await fs.readdir(dirPath);
    
    for (const entry of entries) {
      const entryPath = path.join(dirPath, entry);
      const stat = await fs.stat(entryPath);
      
      if (stat.isDirectory()) {
        totalSize += await getDirectorySize(entryPath);
      } else {
        totalSize += stat.size;
      }
    }
  } catch {
    // ignore errors calculating size
  }
  
  return totalSize;
}

/**
 * Clean up a specific session directory (e.g., after successful download)
 */
export async function cleanupSession(sessionId: string): Promise<boolean> {
  try {
    const sessionPath = path.join(os.tmpdir(), 'exportsnaps', sessionId);
    
    if (!await fs.pathExists(sessionPath)) {
      return true; // already gone
    }

    await fs.remove(sessionPath);
    return true;
  } catch (error) {
    console.warn(`Failed to cleanup session ${sessionId}:`, error instanceof Error ? error.message : String(error));
    return false;
  }
}

/**
 * Get total size of all session directories (for monitoring)
 */
export async function getTotalSessionSize(): Promise<number> {
  try {
    const exportsnapsDir = path.join(os.tmpdir(), 'exportsnaps');
    
    if (!await fs.pathExists(exportsnapsDir)) {
      return 0;
    }

    const entries = await fs.readdir(exportsnapsDir);
    let totalSize = 0;

    for (const entry of entries) {
      const sessionPath = path.join(exportsnapsDir, entry);
      try {
        const stat = await fs.stat(sessionPath);
        if (stat.isDirectory()) {
          totalSize += await getDirectorySize(sessionPath);
        }
      } catch {
        // ignore errors
      }
    }

    return totalSize;
  } catch {
    return 0;
  }
}
