import sharp from 'sharp';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execute = promisify(execFile);

// libvips can retain mapped WebP inputs after a merge. On Windows that
// prevents deleting the working directory and turns a saved item into an error.
if (process.platform === 'win32') sharp.cache(false);

export async function readVideo(videoPath: string, signal?: AbortSignal) {
  const { stdout } = await execute(process.env.FFPROBE_PATH || 'ffprobe', [
    '-v', 'error', '-select_streams', 'v:0', '-show_entries',
    'stream=width,height:stream_side_data=rotation:stream_tags=rotate', '-of', 'json', videoPath,
  ], { signal, windowsHide: true });
  const video = JSON.parse(stdout).streams?.[0];
  if (!video?.width || !video?.height) throw new Error('No playable video stream found.');
  const rotation = video.side_data_list?.find((d: { rotation?: number }) => d.rotation != null)?.rotation
    ?? video.tags?.rotate ?? 0;
  // FFmpeg applies the display rotation before the filter sees its first frame.
  return Math.abs(rotation) % 180 === 90
    ? { width: video.height as number, height: video.width as number }
    : { width: video.width as number, height: video.height as number };
}

type Size = { width: number; height: number };

function sticker(overlayPath: string, size: Size) {
  // Some .png entries contain WebP. Decode by content, not by extension.
  // Use the whole overlay canvas. Center-cropping can remove edge captions.
  return sharp(overlayPath).resize(size.width, size.height, { fit: 'fill' }).png();
}

export async function mergeImages(mainPath: string, overlayPath: string, outputPath: string) {
  const image = sharp(mainPath).autoOrient();
  const { autoOrient } = await image.metadata();
  const layer = await sticker(overlayPath, autoOrient).toBuffer();
  await image.composite([{ input: layer }]).keepExif().jpeg({ quality: 95 }).toFile(outputPath);
}

export async function mergeVideos(videoPath: string, size: Size, overlayPath: string, outputPath: string, signal?: AbortSignal) {
  const png = overlayPath + '.decoded.png';
  await sticker(overlayPath, size).toFile(png);
  await execute(process.env.FFMPEG_PATH || 'ffmpeg', [
    '-nostdin', '-v', 'error', '-i', videoPath, '-i', png,
    '-filter_complex', '[0:v:0][1:v:0]overlay=0:0[out]', '-map', '[out]', '-map', '0:a?',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-fps_mode', 'passthrough',
    '-c:a', 'copy', '-movflags', '+faststart', outputPath,
  ], { signal, windowsHide: true });
}
