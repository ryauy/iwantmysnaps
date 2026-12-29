import { canAccess, outputFolder } from '@/lib/desktop';
import { desktopUsage } from '@/lib/usage';
import { NextRequest } from 'next/server';
import path from 'node:path';
import os from 'node:os';
import fs from 'fs-extra';
import pLimit from 'p-limit';
import { openExport } from '@/lib/zip';
import { formatSSE, generateUniqueFilenames, isValidSessionId } from '@/lib/utils';
import { processMemoryItem } from '@/lib/processor';
import type { MemoryEntry } from '@/lib/history';

// A fast resume can arrive while the previous request is still closing its
// streams. Only one writer at a time may publish files for this session.
const writers = new Map<string, Promise<void>>();

interface Issue {
  error?: string;
  warnings?: string[];
  localCopyFailed?: boolean;
}

export async function GET(req: NextRequest) {
  if (!canAccess(req)) return new Response('Forbidden', { status: 403 });
  const params = req.nextUrl.searchParams;
  const sessionId = params.get('sessionId') ?? '';
  if (!isValidSessionId(sessionId)) return new Response('Invalid session.', { status: 400 });
  const tempDir = path.join(os.tmpdir(), 'exportsnaps', sessionId);
  const manifest = path.join(tempDir, 'memories.json');
  if (!await fs.pathExists(manifest)) return new Response('Session expired. Select your files again.', { status: 404 });

  const timezone = params.get('timezone') || 'UTC';
  const limit = Number(params.get('limit'));
  const offset = Number(params.get('offset'));
  const concurrency = Number(params.get('concurrency') || 4);
  if (![limit, offset, concurrency].every(n => Number.isSafeInteger(n) && n >= 0) || concurrency < 1 || concurrency > 5) {
    return new Response('Invalid processing limits.', { status: 400 });
  }
  const summaryOnly = params.get('summary') === 'true';
  const saveLocal = params.get('saveLocal') === 'true';
  const destination = saveLocal && !summaryOnly ? await outputFolder(tempDir) : undefined;
  if (saveLocal && !summaryOnly && !destination) {
    return new Response('Choose a folder for this export first.', { status: 409 });
  }
  const organizeByMonth = params.get('organizeByMonth') === 'true';
  const organizeByDay = params.get('organizeByDay') === 'true';
  const folder = path.join(tempDir, 'processed');
  const cancelled = new AbortController();
  const signal = AbortSignal.any([req.signal, cancelled.signal]);
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      const send = (event: object) => {
        if (!signal.aborted) controller.enqueue(encoder.encode(formatSSE(event)));
      };

      async function run() {
        if (signal.aborted) return;
        const all: MemoryEntry[] = await fs.readJson(manifest);
        const memories = limit ? all.slice(0, limit) : all;
        const total = memories.length;
        const usage = desktopUsage();
        if (!offset && !summaryOnly) usage?.begin(sessionId, limit > 0);
        const filenames = generateUniqueFilenames(memories, timezone);
        const errorsFile = path.join(tempDir, 'errors.json');
        const issuesFile = path.join(tempDir, 'issues.json');
        const issues: Record<string, Issue> = await fs.pathExists(issuesFile) ? await fs.readJson(issuesFile) : {};
        const errors: string[] = [];
        const warnings: string[] = [];
        let processed = 0, photos = 0, videos = 0, localFailures = 0;
        const progress = (status: string, currentFile = '') =>
          send({ type: 'progress', processed, total, currentFile, status, photos, videos });
        progress(summaryOnly ? 'Checking saved files' : 'Reading ZIP parts');
        const bundle = summaryOnly ? null : await openExport(tempDir);
        try {
          const queue = pLimit(concurrency);
          await Promise.all(memories.map((memory, index) => queue(async () => {
            if (signal.aborted) return;
            const filename = filenames[index];
            const sub = path.join(organizeByMonth ? filename.slice(0, 7) : '', organizeByDay ? filename.slice(0, 10) : '');
            const processedDir = path.join(folder, sub);
            const localOutputDir = destination ? path.join(destination, sub) : undefined;
            try {
              // Resume from files, not client-reported counters. A last item
              // may have finished just as the browser stopped listening.
              const alreadySaved = await fs.pathExists(path.join(processedDir, filename));
              if (!alreadySaved) {
                const previousError = issues[filename]?.error;
                if (summaryOnly || (previousError && index < offset)) {
                  if (previousError) {
                    errors.push(previousError);
                    processed++;
                  }
                  return;
                }
                const result = await processMemoryItem({
                  memory, filename, tempDir, processedDir, localOutputDir, signal, timezone,
                  media: memory.localId ? bundle?.media.get(memory.localId) : undefined,
                  onProgress: status => progress(status, filename),
                });
                if (result.warnings.length) issues[filename] = result;
                else delete issues[filename];
              }
              const issue = issues[filename];
              if (issue?.localCopyFailed) localFailures++;
              for (const warning of issue?.warnings || []) {
                const message = filename + ' — ' + warning;
                warnings.push(message);
                if (!alreadySaved) send({ type: 'warning', message });
              }
              if (memory['Media Type'] === 'Image') photos++;
              else videos++;
              processed++;
              progress('Done', filename);
            } catch (error) {
              if (signal.aborted) return;
              const reason = error instanceof Error ? error.message : 'Processing failed.';
              const message = filename + ' — ' + reason;
              issues[filename] = { error: message };
              errors.push(message);
              send({ type: 'error', message });
              processed++;
              progress('Error', filename);
            }
          })));
        } finally {
          bundle?.close();
          if (!summaryOnly) {
            await fs.writeJson(issuesFile, issues);
            await fs.writeJson(errorsFile, Object.values(issues).flatMap(issue => issue.error ? [issue.error] : []));
          }
        }
        if (usage && !signal.aborted) {
          const recovered = photos + videos;
          usage.finish(sessionId, total, processed, recovered, saveLocal ? recovered - localFailures : null);
          void usage.flush();
        }
        send({ type: 'complete', photos, videos, total, processed, errors, warnings, localFailures,
          errorCount: errors.length, warningCount: warnings.length });
      }

      const previous = writers.get(sessionId) ?? Promise.resolve();
      const job = previous.then(run).catch(error => {
        send({ type: 'fatal', message: error instanceof Error ? error.message : 'Could not process the export.' });
      }).finally(() => {
        if (writers.get(sessionId) === job) writers.delete(sessionId);
        if (!cancelled.signal.aborted) controller.close();
      });
      writers.set(sessionId, job);
    },
    cancel() { cancelled.abort(); },
  });

  return new Response(stream, {
    headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' },
  });
}
