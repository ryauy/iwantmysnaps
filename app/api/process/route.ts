import { NextRequest } from 'next/server';
import path from 'path';
import os from 'os';
import fs from 'fs-extra';
import yauzl from 'yauzl';
import { runInQueue } from '@/lib/queue';
import { checkFfmpeg } from '@/lib/image-processing';
import { indexZip, getZipFile, isZipFile, ZipIndexEntry } from '@/lib/zip';
import { formatSSE, generateUniqueFilenames, isValidSessionId } from '@/lib/utils';
import { processMemoryItem, MemoryEntry } from '@/lib/processor';

export async function GET(req: NextRequest) {
  const searchParams = req.nextUrl.searchParams;
  const sessionId = searchParams.get('sessionId');
  const timezone = searchParams.get('timezone');
  const limitParam = searchParams.get('limit');
  const limit = limitParam ? parseInt(limitParam) : null;
  const offsetParam = searchParams.get('offset');
  const offset = offsetParam ? parseInt(offsetParam) : 0;
  const photosOffsetParam = searchParams.get('photosOffset');
  const photosOffset = photosOffsetParam ? parseInt(photosOffsetParam) : 0;
  const videosOffsetParam = searchParams.get('videosOffset');
  const videosOffset = videosOffsetParam ? parseInt(videosOffsetParam) : 0;
  const saveLocal = searchParams.get('saveLocal') === 'true';
  const organizeByMonth = searchParams.get('organizeByMonth') === 'true';
  const organizeByDay = searchParams.get('organizeByDay') === 'true';

  if (!isValidSessionId(sessionId)) {
    return new Response('Invalid sessionId', { status: 400 });
  }

  const tempDir = path.join(os.tmpdir(), 'exportsnaps', sessionId);
  const memoriesPath = path.join(tempDir, 'memories.json');
  const zipPath = path.join(tempDir, 'upload.zip');
  
  // decide output directory: specific local folder or temp folder for zipping
  const processedDir = path.join(tempDir, 'processed'); // always process to temp for zip
  const localOutputDir = path.join(process.cwd(), 'memories_output');

  if (!fs.existsSync(memoriesPath)) {
    return new Response('Session not found', { status: 404 });
  }

  let memories: unknown;
  try {
    memories = await fs.readJson(memoriesPath);
  } catch (e) {
    return new Response('Failed to read memories.json: invalid JSON', { status: 400 });
  }

  if (!Array.isArray(memories)) {
    return new Response('memories.json must contain an array', { status: 400 });
  }

  await fs.ensureDir(processedDir);

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (data: unknown) => {
        // check if controller is closed or request is aborted
        if (req.signal.aborted || controller.desiredSize === null) {
          return;
        }
        try {
          controller.enqueue(encoder.encode(formatSSE(data)));
        } catch (err) {
          // controller already closed, ignore
          if (err instanceof TypeError && err.message.includes('closed')) {
            return;
          }
          throw err;
        }
      };

      const errorsPath = path.join(tempDir, 'errors.json');
      const errorList: string[] = [];
      
      const saveError = async (error: string) => {
        errorList.push(error);
        try {
          await fs.writeJson(errorsPath, errorList);
        } catch (e) {
          console.warn('Failed to save errors file', e);
        }
      };

      let zipfile: yauzl.ZipFile | null = null;
      let zipIndex: Map<string, ZipIndexEntry> | null = null;
      // cache created directories to avoid repetitive fs.ensureDir calls
      const createdDirs = new Set<string>();

      try {
        // determine the full scope of what we want to process (limit applies here)
        const scopeMemories = limit ? memories.slice(0, limit) : memories;
        const total = scopeMemories.length;
        
        // generate filenames for the entire scope to ensure consistency
        const scopeFilenames = generateUniqueFilenames(scopeMemories, timezone);

        // now apply offset for resumption
        const memoriesToProcess = scopeMemories.slice(offset);
        const filenamesToProcess = scopeFilenames.slice(offset);

        // use atomic counter to avoid race conditions
        let processedCount = offset;
        let photosCount = photosOffset;
        let videosCount = videosOffset;
        const incrementProcessed = (isPhoto?: boolean) => {
          const count = ++processedCount;
          if (isPhoto === true) photosCount++;
          else if (isPhoto === false) videosCount++;
          return count;
        };

        send({ type: 'progress', processed: processedCount, total, currentFile: 'Initializing...', status: 'Starting' });

        const hasFfmpeg = await checkFfmpeg();
        if (!hasFfmpeg) {
            send({ type: 'error', message: 'FFmpeg not found! Please install FFmpeg to continue.' });
            controller.close();
            return;
        }

        // check if using input zip (backup)
        if (fs.existsSync(zipPath)) {
            send({ type: 'progress', processed: processedCount, total, currentFile: 'Validating ZIP...', status: 'Validating' });
            const isValidZip = await isZipFile(zipPath);
            if (!isValidZip) {
                send({ type: 'error', message: 'Uploaded ZIP file is corrupted or invalid' });
                controller.close();
                return;
            }
            
            send({ type: 'progress', processed: processedCount, total, currentFile: 'Indexing ZIP...', status: 'Indexing' });
            try {
                zipIndex = await indexZip(zipPath);
                zipfile = await getZipFile(zipPath);
            } catch (e) {
                send({ type: 'error', message: `Failed to open ZIP file: ${e instanceof Error ? e.message : String(e)}` });
                if (zipfile) zipfile.close();
                controller.close();
                return;
            }
        }

        // prepare formatters outside the loop to save cpu
        const formatOptions: Intl.DateTimeFormatOptions = {
            timeZone: timezone || 'UTC',
            year: 'numeric',
            month: '2-digit',
        };
        const monthFormatter = new Intl.DateTimeFormat('en-CA', formatOptions);
        const dayFormatter = new Intl.DateTimeFormat('en-CA', { ...formatOptions, day: '2-digit' });

        // Push all tasks to the queue. p-limit controls concurrency.
        // We use map instead of a for loop to create promises, but we don't await them immediately.
        const tasks = memoriesToProcess.map((memory: unknown, i: number) => {
             return runInQueue(async () => {
                if (req.signal.aborted) return;

                const mem = memory as MemoryEntry;
                const absoluteIndex = offset + i; // absolute index in the *total* list
                const filename = filenamesToProcess[i];
                const dateStr = mem['Date'];
                const type = mem['Media Type'];

                // validate required fields
                if (!dateStr || typeof dateStr !== 'string') {
                  const errorMsg = `Memory ${absoluteIndex + 1}: Missing or invalid Date field`;
                  send({ type: 'error', message: errorMsg });
                  await saveError(errorMsg);
                  const count = incrementProcessed();
                  if (!req.signal.aborted) {
                    send({ type: 'progress', processed: count, total, currentFile: '', status: 'Error', photos: photosCount, videos: videosCount });
                  }
                  return;
                }
                
                if (!type || typeof type !== 'string') {
                  const errorMsg = `Memory ${absoluteIndex + 1}: Missing or invalid Media Type field`;
                  send({ type: 'error', message: errorMsg });
                  await saveError(errorMsg);
                  const count = incrementProcessed();
                  if (!req.signal.aborted) {
                    send({ type: 'progress', processed: count, total, currentFile: '', status: 'Error', photos: photosCount, videos: videosCount });
                  }
                  return;
                }

                let dateObj = new Date(dateStr);
                if (isNaN(dateObj.getTime())) {
                    dateObj = new Date();
                }

                 // determine subfolders
                let relativePath = '';
                
                const getFolderDate = (formatter: Intl.DateTimeFormat) => {
                    try {
                        return formatter.format(dateObj);
                    } catch {
                         const iso = dateObj.toISOString();
                         // simple fallback
                         if (formatter.resolvedOptions().day) return iso.slice(0, 10);
                         return iso.slice(0, 7);
                    }
                };

                if (organizeByMonth) {
                    const monthFolder = getFolderDate(monthFormatter);
                    relativePath = path.join(relativePath, monthFolder);
                }

                if (organizeByDay) {
                    const dayFolder = getFolderDate(dayFormatter);
                    relativePath = path.join(relativePath, dayFolder);
                }

                try {
                  const result = await processMemoryItem({
                    memory: mem,
                    absoluteIndex,
                    filename,
                    tempDir,
                    processedDir,
                    localOutputDir,
                    zipfile,
                    zipIndex,
                    saveLocal,
                    relativePath,
                    createdDirs,
                    onProgress: (status) => {
                        send({ type: 'progress', processed: processedCount, total, currentFile: filename, status });
                    },
                    signal: req.signal
                  });

                  // success - track type
                  const count = incrementProcessed(result.isPhoto);
                  if (!req.signal.aborted) {
                       send({ type: 'progress', processed: count, total, currentFile: filename, status: 'Done', photos: photosCount, videos: videosCount });
                  }

                } catch (err: unknown) {
                  // skip error handling if aborted (expected when pausing)
                  if (req.signal.aborted || (err instanceof Error && err.message === 'Aborted')) {
                    return;
                  }
                  const errorMessage = err instanceof Error ? err.message : String(err);
                  const fullError = `Failed ${filename}: ${errorMessage}`;
                  send({ type: 'error', message: fullError });
                  await saveError(fullError);
                  // error - don't track type
                  const count = incrementProcessed();
                  if (!req.signal.aborted) {
                       send({ type: 'progress', processed: count, total, currentFile: filename, status: 'Error', photos: photosCount, videos: videosCount });
                  }
                }
            }, req.signal);
        });

        try {
            await Promise.all(tasks);
        } catch (error: unknown) {
              // if aborted, just close gracefully - don't treat as error
              if (req.signal.aborted || (error instanceof Error && error.message === 'Aborted')) {
                if (zipfile) zipfile.close();
                controller.close();
                return;
              }
              // rethrow unexpected errors
              throw error;
        }

        // save final error list
        await fs.writeJson(errorsPath, errorList);
        
        send({ type: 'complete', errorCount: errorList.length });
        if (zipfile) zipfile.close();
        controller.close();

      } catch (error: unknown) {
        // skip logging if aborted (expected when pausing)
        if (!req.signal.aborted && !(error instanceof Error && error.message === 'Aborted')) {
          console.error('Process error:', error);
          const errorMessage = error instanceof Error ? error.message : String(error);
          send({ type: 'error', message: 'Fatal processing error: ' + errorMessage });
        }
        if (zipfile) zipfile.close();
        controller.close();
      }
    }
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    },
  });
}
