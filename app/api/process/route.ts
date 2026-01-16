import { NextRequest } from 'next/server';
import path from 'path';
import os from 'os';
import fs from 'fs-extra';
import yauzl from 'yauzl';
import { runInQueue } from '@/lib/queue';
import { downloadFile } from '@/lib/downloader';
import { mergeImages, mergeVideos, processImage, checkFfmpeg } from '@/lib/image-processing';
import { writeMetadata } from '@/lib/metadata';
import { indexZip, getZipFile, extractEntry, isZipFile, extractIndividualZip, ZipIndexEntry } from '@/lib/zip';
import { formatSSE, extractIdFromUrl, generateUniqueFilenames, isValidSessionId } from '@/lib/utils';

// define memory entry interface for type safety
interface MemoryEntry {
  'Date': string;
  'Media Type': string;
  'Location'?: string;
  'Download Link'?: string;
  'Media Download Url'?: string;
  'Download Request Body'?: string | Record<string, unknown>;
  'Headers'?: Record<string, string>;
  [key: string]: unknown;
}

export async function GET(req: NextRequest) {
  const searchParams = req.nextUrl.searchParams;
  const sessionId = searchParams.get('sessionId');
  const timezone = searchParams.get('timezone');
  const limitParam = searchParams.get('limit');
  const limit = limitParam ? parseInt(limitParam) : null;
  const offsetParam = searchParams.get('offset');
  const offset = offsetParam ? parseInt(offsetParam) : 0;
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
        controller.enqueue(encoder.encode(formatSSE(data)));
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
        let photosCount = 0;
        let videosCount = 0;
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

        const tasks = memoriesToProcess.map((memory: unknown, i: number) => {
          return runInQueue(async () => {
            if (req.signal.aborted) return;

            // type guard for memory entry
            const mem = memory as MemoryEntry;
            const absoluteIndex = offset + i;
            const dateStr = mem['Date'];
            const type = mem['Media Type'];
            const isPhoto = type === 'Image' || type === 'PHOTO';
            const isVideo = type === 'Video' || type === 'VIDEO';
            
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
              send({ type: 'error', message: `Memory ${absoluteIndex + 1}: Invalid date format, using current date` });
              dateObj = new Date();
            }
            
            // prefer "media download url" (direct aws link) over "download link" (app.snapchat.com link which might 405)
            const mediaDownloadUrl = mem['Media Download Url'];
            const downloadLink = mediaDownloadUrl || mem['Download Link'];

            const idFromUrl = extractIdFromUrl(downloadLink) || extractIdFromUrl(mem['Download Link']);
            
            // use pre-calculated filename
            const filename = filenamesToProcess[i];
            const id = absoluteIndex.toString().padStart(5, '0'); // Still use ID for safe temp files
            const ext = (type === 'Video' || type === 'VIDEO') ? 'mp4' : 'jpg';
            
            // determine subfolders
            let relativePath = '';
            
            const getFolderDate = (opts: Intl.DateTimeFormatOptions) => {
                try {
                    return new Intl.DateTimeFormat('en-CA', opts).format(dateObj);
                } catch {
                     // Fallback
                     const iso = dateObj.toISOString();
                     if (opts.day) return iso.slice(0, 10);
                     return iso.slice(0, 7);
                }
            };

            const formatOptions: Intl.DateTimeFormatOptions = {
                timeZone: timezone || 'UTC',
                year: 'numeric',
                month: '2-digit',
            };

            if (organizeByMonth) {
                const monthFolder = getFolderDate(formatOptions);
                relativePath = path.join(relativePath, monthFolder);
            }

            if (organizeByDay) {
                const dayOptions = { ...formatOptions, day: '2-digit' } as const;
                const dayFolder = getFolderDate(dayOptions);
                relativePath = path.join(relativePath, dayFolder);
            }

            const targetDir = path.join(processedDir, relativePath);
            if (targetDir !== processedDir) {
                await fs.ensureDir(targetDir);
            }

            const finalPath = path.join(targetDir, filename);
            const tempMainPath = path.join(tempDir, `${id}_main.${ext}`);
            const tempOverlayPath = path.join(tempDir, `${id}_overlay.png`);
            
            // new: temp path for initial download (could be zip or media)
            const tempDownloadPath = path.join(tempDir, `${id}_download_raw`);

            send({ type: 'progress', processed: processedCount, total, currentFile: filename, status: 'Processing' });

            try {
              let hasOverlay = false;
              let mainEntry = null;
              let overlayEntry = null;

              // 1. try to find in input zip first (if uploaded a backup zip)
              if (zipIndex && idFromUrl && zipIndex.has(idFromUrl)) {
                  const record = zipIndex.get(idFromUrl);
                  if (record) {
                    mainEntry = record.main || null;
                    overlayEntry = record.overlay || null;
                  }
              }

              if (mainEntry && zipfile) {
                  // extract from backup zip
                  send({ type: 'progress', processed: processedCount, total, currentFile: filename, status: 'Extracting' });
                  await extractEntry(zipfile, mainEntry, tempMainPath);
                  
                  if (overlayEntry) {
                      try {
                          await extractEntry(zipfile, overlayEntry, tempOverlayPath);
                          hasOverlay = true;
                      } catch { /* ignore */ }
                  }
              } else {
                  // 2. fallback to download (individual link)
                  if (!downloadLink || typeof downloadLink !== 'string') {
                    throw new Error('No download link available and not found in ZIP');
                  }
                  
                  // validate URL format
                  try {
                    new URL(downloadLink);
                  } catch {
                    throw new Error(`Invalid download URL format: ${downloadLink.substring(0, 50)}...`);
                  }
                  
                  send({ type: 'progress', processed: processedCount, total, currentFile: filename, status: 'Downloading' });
                  
                  const downloadBody = mem['Download Request Body'];
                  const method = downloadBody ? 'POST' : 'GET';
                  const headers = mem['Headers'];

                  // download to generic temp file first
                  await downloadFile(downloadLink, tempDownloadPath, method, downloadBody, headers);
                  
                  // check if it is a zip (overlay case)
                  if (await isZipFile(tempDownloadPath)) {
                      send({ type: 'progress', processed: processedCount, total, currentFile: filename, status: 'Unzipping' });
                      const extractionDir = path.join(tempDir, `${id}_extract`);
                      await fs.ensureDir(extractionDir);
                      
                      const { mainPath: extractedMain, overlayPath: extractedOverlay } = await extractIndividualZip(tempDownloadPath, extractionDir);
                      
                      if (extractedMain) {
                          await fs.move(extractedMain, tempMainPath, { overwrite: true });
                          if (extractedOverlay) {
                              await fs.move(extractedOverlay, tempOverlayPath, { overwrite: true });
                              hasOverlay = true;
                          }
                      } else {
                          // fallback: rename raw to main if extraction failed? no, raw is zip.
                          throw new Error('Downloaded zip contained no recognized media');
                      }
                      
                      // cleanup extraction dir
                      await fs.remove(extractionDir);
                  } else {
                      // it's a direct file
                      await fs.move(tempDownloadPath, tempMainPath, { overwrite: true });
                  }
                  
                  // cleanup raw download
                  await fs.remove(tempDownloadPath);
              }

              // merge or copy
              if (hasOverlay) {
                  send({ type: 'progress', processed: processedCount, total, currentFile: filename, status: 'Merging' });
                  try {
                      if (ext === 'mp4') {
                          await mergeVideos(tempMainPath, tempOverlayPath, finalPath);
                      } else {
                          await mergeImages(tempMainPath, tempOverlayPath, finalPath);
                      }
                  } catch (mergeErr) {
                      console.warn(`Merge failed for ${filename}, falling back to original`, mergeErr);
                      send({ type: 'progress', processed: processedCount, total, currentFile: filename, status: 'Merge Failed (Copying)' });
                      await processImage(tempMainPath, finalPath);
                  }
              } else {
                  await processImage(tempMainPath, finalPath);
              }

              // metadata
              send({ type: 'progress', processed: processedCount, total, currentFile: filename, status: 'Tagging' });
              const location = mem['Location'];
              await writeMetadata(finalPath, dateObj.toISOString(), typeof location === 'string' ? location : undefined);

              // copy to local if needed
              if (saveLocal) {
                  const localTargetDir = path.join(localOutputDir, relativePath);
                  await fs.ensureDir(localTargetDir);
                  await fs.copy(finalPath, path.join(localTargetDir, filename));
              }

              // cleanup temp files
              await fs.remove(tempMainPath);
              if (hasOverlay) await fs.remove(tempOverlayPath);

              // success - track type
              const count = incrementProcessed(isPhoto);
              if (!req.signal.aborted) {
                   send({ type: 'progress', processed: count, total, currentFile: filename, status: 'Done', photos: photosCount, videos: videosCount });
              }

            } catch (err: unknown) {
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

        await Promise.all(tasks);

        // save final error list
        await fs.writeJson(errorsPath, errorList);
        
        send({ type: 'complete', errorCount: errorList.length });
        if (zipfile) zipfile.close();
        controller.close();

      } catch (error: unknown) {
        console.error('Process error:', error);
        const errorMessage = error instanceof Error ? error.message : String(error);
        send({ type: 'error', message: 'Fatal processing error: ' + errorMessage });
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
