import { NextRequest, NextResponse } from 'next/server';
import { v4 as uuidv4 } from 'uuid';
import fs from 'fs-extra';
import path from 'path';
import os from 'os';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { isZipFile } from '@/lib/zip';
import { config } from '@/lib/config';

export async function POST(req: NextRequest) {
  const sessionId = uuidv4();
  const tempDir = path.join(os.tmpdir(), 'exportsnaps', sessionId);

  try {
    await fs.ensureDir(tempDir);

    const fileName = req.headers.get('x-file-name') || '';
    const contentType = req.headers.get('content-type') || '';
    
    let targetFilename = 'memories.json';
    let isZip = false;

    if (fileName.endsWith('.zip') || contentType.includes('zip')) {
        targetFilename = 'upload.zip';
        isZip = true;
    } else if (fileName.endsWith('.html') || contentType.includes('html')) {
        targetFilename = 'memories.html';
    } else if (fileName.endsWith('memories_history.json') || fileName === 'memories.json' || contentType.includes('json')) {
        targetFilename = 'memories_history.json';
    }

    const filePath = path.join(tempDir, targetFilename);

    if (req.body) {
        let uploadedBytes = 0;
        const reader = req.body.getReader();
        const sourceStream = new Readable({
            async read() {
                try {
                    const { done, value } = await reader.read();
                    if (done) {
                        this.push(null);
                        return;
                    }
                    uploadedBytes += value.length;
                    if (uploadedBytes > config.maxUploadSize) {
                        const maxGB = (config.maxUploadSize / (1024 * 1024 * 1024)).toFixed(1);
                        this.destroy(new Error(`Upload exceeds size limit (${maxGB}GB)`));
                        return;
                    }
                    this.push(Buffer.from(value));
                } catch (e) {
                    this.destroy(e as Error);
                }
            }
        });

        await pipeline(sourceStream, fs.createWriteStream(filePath));
    } else {
        return NextResponse.json({ error: 'No body provided' }, { status: 400 });
    }

    // validate file content matches expected type
    if (isZip) {
        const isValidZip = await isZipFile(filePath);
        if (!isValidZip) {
            await fs.remove(tempDir).catch(() => {});
            return NextResponse.json({ error: 'Uploaded file is not a valid ZIP archive' }, { status: 400 });
        }
    } else if (targetFilename.endsWith('.json')) {
        try {
            const content = await fs.readJson(filePath);
            if (typeof content !== 'object' || content === null) {
                await fs.remove(tempDir).catch(() => {});
                return NextResponse.json({ error: 'Uploaded file is not valid JSON' }, { status: 400 });
            }
        } catch (e) {
            await fs.remove(tempDir).catch(() => {});
            return NextResponse.json({ error: 'Uploaded file contains invalid JSON' }, { status: 400 });
        }
    }

    return NextResponse.json({ sessionId, isZip });
  } catch (error: unknown) {
    console.error('Upload error:', error);
    // Cleanup on failure
    await fs.remove(tempDir).catch(() => {});
    
    const errorMessage = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: 'Upload failed: ' + errorMessage }, { status: 500 });
  }
}
