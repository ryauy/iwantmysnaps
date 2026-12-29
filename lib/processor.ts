import path from 'node:path';
import fs from 'fs-extra';
import sharp from 'sharp';
import { extractEntry, extractIndividualZip, isZipFile, type Media } from './zip';
import { downloadFile } from './downloader';
import { mergeImages, mergeVideos, readVideo } from './image-processing';
import { writeMetadata } from './metadata';
import type { MemoryEntry } from './history';

interface ProcessContext {
  memory: MemoryEntry;
  media?: Media;
  filename: string;
  tempDir: string;
  processedDir: string;
  localOutputDir?: string;
  timezone: string;
  onProgress: (status: string) => void;
  signal: AbortSignal;
}

async function retrieve(ctx: ProcessContext, main: string, overlay: string) {
  const { memory, media, signal, onProgress } = ctx;
  if (memory.localId) {
    if (!media) throw new Error('The ZIP part containing this file is missing.');
    onProgress('Extracting');
    await extractEntry(media.main, main, signal);
    if (!media.overlay) return 'none';
    try {
      await extractEntry(media.overlay, overlay, signal);
      return 'ready';
    } catch (error) {
      if (signal.aborted) throw error;
      return 'damaged';
    }
  }

  const direct = memory['Media Download Url'];
  const fallback = memory['Download Link'];
  const url = direct || fallback;
  if (!url) throw new Error('Missing file and download link.');
  const raw = main + '.download';
  onProgress('Downloading');
  const body = memory['Download Request Body'];
  try {
    await downloadFile(url, raw, body ? 'POST' : 'GET', body, memory.Headers, signal);
  } catch (error) {
    if (signal.aborted || !direct || !fallback || direct === fallback) throw error;
    onProgress('Retrying download');
    await downloadFile(fallback, raw, 'GET', undefined, memory.Headers, signal);
  }
  if (await isZipFile(raw)) return extractIndividualZip(raw, main, overlay, signal);
  await fs.rename(raw, main);
  return 'none';
}

// A second export may contain a different photo taken at exactly the same
// second. Never overwrite a previous local backup, even on concurrent saves.
async function saveLocal(file: string, dir: string, filename: string, time: Date) {
  await fs.ensureDir(dir);
  const { name, ext } = path.parse(filename);
  for (let i = 0; ; i++) {
    const target = path.join(dir, i ? name + '-' + i + ext : filename);
    try {
      await fs.copyFile(file, target, fs.constants.COPYFILE_EXCL);
      await fs.utimes(target, time, time);
      return;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
  }
}

export async function processMemoryItem(ctx: ProcessContext) {
  const { memory, filename, onProgress, signal } = ctx;
  const isPhoto = memory['Media Type'] === 'Image';
  const warnings: string[] = [];
  let localCopyFailed = false;
  const work = await fs.mkdtemp(path.join(ctx.tempDir, 'item-'));
  const main = path.join(work, isPhoto ? 'main.jpg' : 'main.mp4');
  const overlay = path.join(work, 'overlay.png');
  const result = path.join(work, filename);
  const finalPath = path.join(ctx.processedDir, filename);
  try {
    const layer = await retrieve(ctx, main, overlay);
    signal.throwIfAborted();

    const image = isPhoto ? await sharp(main).metadata().catch(() => {
      throw new Error('Could not read the photo. Check the export or download link.');
    }) : null;
    const video = !isPhoto ? await readVideo(main, signal).catch(error => {
      signal.throwIfAborted();
      if (error.code === 'ENOENT') throw new Error('Install FFmpeg with ffprobe to read videos.');
      throw new Error('Could not read the video. Check the export or download link.');
    }) : null;
    let merged = false;
    if (layer === 'ready') {
      onProgress('Merging');
      try {
        if (video) await mergeVideos(main, video, overlay, result, signal);
        else await mergeImages(main, overlay, result);
        merged = true;
      } catch {
        signal.throwIfAborted();
        await fs.remove(result);
      }
    }
    if (!merged) {
      if (layer !== 'none') warnings.push('Saved without the caption because the overlay could not be read or merged.');
      if (image && image.format !== 'jpeg') {
        await sharp(main).autoOrient().keepExif().jpeg({ quality: 95 }).toFile(result);
      } else {
        // Headers alone can survive a truncated JPEG. Force a decode without
        // recompressing the user's original when there is no caption.
        if (image) await sharp(main, { failOn: 'truncated' }).resize(1, 1).raw().toBuffer().catch(() => {
          throw new Error('Photo data is damaged. Download the original ZIP again.');
        });
        await fs.rename(main, result);
      }
    }
    signal.throwIfAborted();
    const date = new Date(memory.Date);
    if (!memory.unverified) {
      onProgress('Tagging');
      try {
        await writeMetadata(result, date, ctx.timezone, memory.Location);
      } catch {
        warnings.push('Saved the media, but could not restore all date and location tags.');
      }
    }
    signal.throwIfAborted();
    await fs.ensureDir(ctx.processedDir);
    await fs.utimes(result, date, date);
    // Only completed files ever appear in the download.
    await fs.rename(result, finalPath);
    if (ctx.localOutputDir) {
      try {
        await saveLocal(finalPath, ctx.localOutputDir, filename, date);
      } catch {
        localCopyFailed = true;
        warnings.push('Could not save the local copy. Download the ZIP to keep this file.');
      }
    }
    return { warnings, localCopyFailed };
  } finally {
    await fs.remove(work);
  }
}
