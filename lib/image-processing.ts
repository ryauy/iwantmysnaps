import sharp from 'sharp';
import fs from 'fs-extra';
import ffmpeg from 'fluent-ffmpeg';

export async function checkFfmpeg(): Promise<boolean> {
  return new Promise((resolve) => {
    ffmpeg.getAvailableFormats((err) => {
      if (err) {
        resolve(false);
      } else {
        resolve(true);
      }
    });
  });
}

export async function mergeImages(mainPath: string, overlayPath: string, outputPath: string): Promise<void> {
  try {
    // check if files exist
    if (!fs.existsSync(mainPath)) {
      throw new Error(`Main image not found: ${mainPath}`);
    }
    if (!fs.existsSync(overlayPath)) {
      throw new Error(`Overlay image not found: ${overlayPath}`);
    }

    // read metadata to get dimensions
    const mainImage = sharp(mainPath);
    const metadata = await mainImage.metadata();

    if (!metadata.width || !metadata.height) {
      throw new Error('Could not determine image dimensions');
    }

    // resize overlay to match main image dimensions exactly
    const overlayBuffer = await sharp(overlayPath)
      .resize(metadata.width, metadata.height, { fit: 'fill' })
      .toBuffer();

    await mainImage
      .composite([{ input: overlayBuffer, gravity: 'center' }])
      .toFile(outputPath);

  } catch (error) {
    console.error('Merge error:', error);
    throw error;
  }
}

export async function mergeVideos(videoPath: string, overlayPath: string, outputPath: string, signal?: AbortSignal): Promise<void> {
  // fast fail if no ffmpeg
  const hasFfmpeg = await checkFfmpeg();
  if (!hasFfmpeg) {
      throw new Error('FFmpeg not found on system');
  }

  return new Promise((resolve, reject) => {
    // Check if files exist
    if (!fs.existsSync(videoPath)) {
      return reject(new Error(`Video not found: ${videoPath}`));
    }
    if (!fs.existsSync(overlayPath)) {
      return reject(new Error(`Overlay not found: ${overlayPath}`));
    }

    if (signal?.aborted) {
        return reject(new Error('Aborted'));
    }

    const command = ffmpeg(videoPath)
      .input(overlayPath)
      .complexFilter([
        // Resize overlay to match video dimensions
        '[1:v][0:v]scale2ref[ovr][base]',
        // Overlay it
        '[base][ovr]overlay=0:0'
      ])
      // Use H.264 for compatibility
      .outputOptions([
          '-c:v libx264',
          '-pix_fmt yuv420p',
          '-c:a copy' // Copy audio without re-encoding if possible, or use aac
      ])
      .on('error', (err) => {
        const msg = err.message || '';
        // Check for various kill signals/messages
        if (
            msg.includes('SIGKILL') || 
            msg.includes('ffmpeg was killed') || 
            msg.includes('Aborted') ||
            msg.includes('SIGTERM')
        ) {
            reject(new Error('Aborted'));
        } else {
            console.error('FFmpeg error details:', err);
            reject(err);
        }
      })
      .on('end', () => resolve())
      .save(outputPath);

    if (signal) {
        signal.addEventListener('abort', () => {
            command.kill('SIGKILL');
            reject(new Error('Aborted'));
        });
    }
  });
}

export async function processImage(inputPath: string, outputPath: string): Promise<void> {
    // just copy if no merge needed, or convert format
    await fs.copy(inputPath, outputPath);
}
