import path from 'path';
import fs from 'fs-extra';
import yauzl from 'yauzl';
import { extractEntry, extractIndividualZip, ZipIndexEntry } from '@/lib/zip';
import { extractIdFromUrl } from '@/lib/utils';
import { downloadFile } from '@/lib/downloader';
import { mergeImages, mergeVideos, processImage } from '@/lib/image-processing';
import { writeMetadata } from '@/lib/metadata';

export interface MemoryEntry {
  'Date': string;
  'Media Type': string;
  'Location'?: string;
  'Download Link'?: string;
  'Media Download Url'?: string;
  'Download Request Body'?: string | Record<string, unknown>;
  'Headers'?: Record<string, string>;
  [key: string]: unknown;
}

interface ProcessContext {
  memory: MemoryEntry;
  absoluteIndex: number;
  filename: string;
  tempDir: string;
  processedDir: string;
  localOutputDir: string;
  zipfile: yauzl.ZipFile | null;
  zipIndex: Map<string, ZipIndexEntry> | null;
  saveLocal: boolean;
  relativePath: string;
  onProgress: (status: string) => void;
  createdDirs: Set<string>;
}

export async function processMemoryItem(ctx: ProcessContext): Promise<{ isPhoto: boolean }> {
    const { 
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
        onProgress,
        createdDirs
    } = ctx;

    const type = mem['Media Type'];
    const isPhoto = type === 'Image' || type === 'PHOTO';
    const ext = (type === 'Video' || type === 'VIDEO') ? 'mp4' : 'jpg';
    
    // prefer "media download url" (direct aws link) over "download link"
    const mediaDownloadUrl = mem['Media Download Url'];
    const downloadLink = mediaDownloadUrl || mem['Download Link'];
    const idFromUrl = extractIdFromUrl(downloadLink) || extractIdFromUrl(mem['Download Link']);
    
    const id = absoluteIndex.toString().padStart(5, '0');
    
    const targetDir = path.join(processedDir, relativePath);
    if (targetDir !== processedDir && !createdDirs.has(targetDir)) {
        await fs.ensureDir(targetDir);
        createdDirs.add(targetDir);
    }

    const finalPath = path.join(targetDir, filename);
    const tempMainPath = path.join(tempDir, `${id}_main.${ext}`);
    const tempOverlayPath = path.join(tempDir, `${id}_overlay.png`);
    const tempDownloadPath = path.join(tempDir, `${id}_download_raw`);

    onProgress('Processing');

    let hasOverlay = false;
    let mainEntry = null;
    let overlayEntry = null;

    // 1. try to find in input zip first
    if (zipIndex && idFromUrl && zipIndex.has(idFromUrl)) {
        const record = zipIndex.get(idFromUrl);
        if (record) {
          mainEntry = record.main || null;
          overlayEntry = record.overlay || null;
        }
    }

    if (mainEntry && zipfile) {
        onProgress('Extracting');
        await extractEntry(zipfile, mainEntry, tempMainPath);
        
        if (overlayEntry) {
            try {
                await extractEntry(zipfile, overlayEntry, tempOverlayPath);
                hasOverlay = true;
            } catch { /* ignore */ }
        }
    } else {
        // 2. fallback to download
        if (!downloadLink || typeof downloadLink !== 'string') {
          throw new Error('No download link available and not found in ZIP');
        }
        
        try {
          new URL(downloadLink);
        } catch {
          throw new Error(`Invalid download URL format: ${downloadLink.substring(0, 50)}...`);
        }
        
        onProgress('Downloading');
        
        const downloadBody = mem['Download Request Body'];
        const method = downloadBody ? 'POST' : 'GET';
        const headers = mem['Headers'];

        const fallbackLink = mediaDownloadUrl ? mem['Download Link'] : null;
        
        try {
          await downloadFile(downloadLink, tempDownloadPath, method, downloadBody, headers);
        } catch (error) {
          const isNetworkError = error instanceof Error && (
            error.message.includes('HTTP 500') || 
            error.message.includes('HTTP 502') || 
            error.message.includes('HTTP 503') || 
            error.message.includes('HTTP 504') || 
            error.message.includes('ETIMEDOUT') || 
            error.message.includes('ECONNRESET') ||
            error.message.includes('Network error')
          );

          if (isNetworkError && mediaDownloadUrl && fallbackLink && typeof fallbackLink === 'string') {
            onProgress('Retrying Download');
            try {
              // add a small delay before retry
              await new Promise(resolve => setTimeout(resolve, 1000));
              await downloadFile(fallbackLink, tempDownloadPath, 'GET', undefined, headers);
            } catch (fallbackError) {
              throw error; // throw original error to show what actually failed first
            }
          } else {
            throw error;
          }
        }
        
        // check if it is a zip (overlay case)
        if (await fs.pathExists(tempDownloadPath)) { // sanity check
            // Note: isZipFile from lib/zip should be used, but for simplicity here checking existence first
             // ... actually, we need to import isZipFile from lib/zip
        }
        
        // Dynamic import or passed dependency would be better for circular deps, 
        // but simple import is fine here as lib/zip doesn't import processor.
    }
    
    // We need isZipFile. I'll import it above.
    const { isZipFile: checkZip } = await import('@/lib/zip');

    // Continuing download logic...
    if (!mainEntry && await fs.pathExists(tempDownloadPath)) {
         if (await checkZip(tempDownloadPath)) {
            onProgress('Unzipping');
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
                throw new Error('Downloaded zip contained no recognized media');
            }
            await fs.remove(extractionDir);
        } else {
            await fs.move(tempDownloadPath, tempMainPath, { overwrite: true });
        }
        await fs.remove(tempDownloadPath);
    }

    // merge or copy
    if (hasOverlay) {
        onProgress('Merging');
        try {
            if (ext === 'mp4') {
                await mergeVideos(tempMainPath, tempOverlayPath, finalPath);
            } else {
                await mergeImages(tempMainPath, tempOverlayPath, finalPath);
            }
        } catch (mergeErr) {
            console.warn(`Merge failed for ${filename}, falling back to original`, mergeErr);
            onProgress('Merge Failed (Copying)');
            await processImage(tempMainPath, finalPath);
        }
    } else {
        await processImage(tempMainPath, finalPath);
    }

    // metadata
    onProgress('Tagging');
    const location = mem['Location'];
    const dateStr = mem['Date'];
    const dateObj = new Date(dateStr); // Assumed valid by caller
    await writeMetadata(finalPath, dateObj.toISOString(), typeof location === 'string' ? location : undefined);

    // copy to local if needed
    if (saveLocal) {
        const localTargetDir = path.join(localOutputDir, relativePath);
        if (!createdDirs.has(localTargetDir)) {
            await fs.ensureDir(localTargetDir);
            createdDirs.add(localTargetDir);
        }
        await fs.copy(finalPath, path.join(localTargetDir, filename));
    }

    // cleanup temp files
    await fs.remove(tempMainPath);
    if (hasOverlay) await fs.remove(tempOverlayPath);

    return { isPhoto };
}
