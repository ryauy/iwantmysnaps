import yauzl from 'yauzl';
import fs from 'fs-extra';
import path from 'path';

export interface ZipIndexEntry {
    main?: yauzl.Entry;
    overlay?: yauzl.Entry;
    dateStr?: string;
}

// helper to open zip and build index
export function indexZip(zipPath: string): Promise<Map<string, ZipIndexEntry>> {
    return new Promise((resolve, reject) => {
        const index = new Map<string, ZipIndexEntry>();
        yauzl.open(zipPath, { lazyEntries: true }, (err, zipfile) => {
            if (err) {
                return reject(new Error(`Failed to open ZIP file: ${err.message}`));
            }
            if (!zipfile) {
                return reject(new Error('Failed to open zip: file handle is null'));
            }

            zipfile.readEntry();
            zipfile.on('entry', (entry) => {
                const match = entry.fileName.match(/^(\d{4}-\d{2}-\d{2})_([A-Za-z0-9-]+)-(main|overlay)\.(jpg|mp4|png)$/);
                if (match) {
                    const id = match[2];
                    const type = match[3]; 
                    
                    if (!index.has(id)) {
                        index.set(id, { dateStr: match[1] });
                    }
                    const record = index.get(id)!;
                    if (type === 'main') record.main = entry;
                    if (type === 'overlay') record.overlay = entry;
                }
                zipfile.readEntry();
            });
            zipfile.on('end', () => {
                resolve(index);
            });
            zipfile.on('error', (err) => {
                reject(new Error(`ZIP read error: ${err.message}`));
            });
        });
    });
}

export function getZipFile(zipPath: string): Promise<yauzl.ZipFile> {
    return new Promise((resolve, reject) => {
        yauzl.open(zipPath, { lazyEntries: true }, (err, zipfile) => {
             if (err) {
                 reject(new Error(`Failed to open ZIP file: ${err.message}`));
             } else if (!zipfile) {
                 reject(new Error('Failed to open zip: file handle is null'));
             } else {
                 resolve(zipfile);
             }
        });
    });
}

export function extractEntry(zipfile: yauzl.ZipFile, entry: yauzl.Entry, destPath: string): Promise<void> {
    return new Promise((resolve, reject) => {
        zipfile.openReadStream(entry, (err, readStream) => {
            if (err || !readStream) return reject(err);
            const writeStream = fs.createWriteStream(destPath);
            readStream.pipe(writeStream);
            writeStream.on('finish', resolve);
            writeStream.on('error', reject);
        });
    });
}

export function readEntryToBuffer(zipfile: yauzl.ZipFile, entry: yauzl.Entry): Promise<Buffer> {
    return new Promise((resolve, reject) => {
        zipfile.openReadStream(entry, (err, readStream) => {
            if (err || !readStream) return reject(err);
            const chunks: Buffer[] = [];
            readStream.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
            readStream.on('end', () => resolve(Buffer.concat(chunks)));
            readStream.on('error', reject);
        });
    });
}

// helper to check if a file is a zip
export async function isZipFile(filePath: string): Promise<boolean> {
    try {
        const buffer = Buffer.alloc(4);
        const fd = await fs.open(filePath, 'r');
        await fs.read(fd, buffer, 0, 4, 0);
        await fs.close(fd);
        // PK\x03\x04
        return buffer[0] === 0x50 && buffer[1] === 0x4B && buffer[2] === 0x03 && buffer[3] === 0x04;
    } catch {
        return false;
    }
}

// extract main and overlay from a downloaded individual memory zip
export async function extractIndividualZip(zipPath: string, outputDir: string): Promise<{ mainPath: string | null, overlayPath: string | null }> {
    return new Promise((resolve, reject) => {
        let mainPath: string | null = null;
        let overlayPath: string | null = null;
        let pending = 0;
        let closed = false;

        yauzl.open(zipPath, { lazyEntries: true }, (err, zipfile) => {
            if (err) return reject(err);
            if (!zipfile) return reject(new Error('Failed to open zip'));

            zipfile.readEntry();
            zipfile.on('entry', (entry) => {
                if (/\/$/.test(entry.fileName)) {
                    // directory
                    zipfile.readEntry();
                    return;
                }

                // Logic to identify files
                // Look for 'overlay' in name or png
                const lowerName = entry.fileName.toLowerCase();
                const isOverlay = lowerName.includes('overlay') || lowerName.endsWith('.png');
                const isMain = !isOverlay && (lowerName.endsWith('.jpg') || lowerName.endsWith('.mp4') || lowerName.endsWith('.mov'));

                // fallback: if we haven't found main, and it's a jpg/mp4, assume main
                // if we haven't found overlay, and it's png, assume overlay
                
                if (isMain) {
                    const ext = path.extname(entry.fileName);
                    const dest = path.join(outputDir, `extracted_main${ext}`);
                    mainPath = dest;
                    pending++;
                    zipfile.openReadStream(entry, (err, readStream) => {
                        if (err) return reject(err); // Note: this might leak other streams if not careful
                        if (!readStream) return reject(new Error('Stream error'));
                        const ws = fs.createWriteStream(dest);
                        readStream.pipe(ws);
                        ws.on('finish', () => {
                            pending--;
                            if (closed && pending === 0) resolve({ mainPath, overlayPath });
                        });
                    });
                } else if (isOverlay) {
                    const dest = path.join(outputDir, `extracted_overlay.png`);
                    overlayPath = dest;
                    pending++;
                    zipfile.openReadStream(entry, (err, readStream) => {
                        if (err) return reject(err);
                        if (!readStream) return reject(new Error('Stream error'));
                        const ws = fs.createWriteStream(dest);
                        readStream.pipe(ws);
                        ws.on('finish', () => {
                            pending--;
                            if (closed && pending === 0) resolve({ mainPath, overlayPath });
                        });
                    });
                }
                
                zipfile.readEntry();
            });
            zipfile.on('end', () => {
                closed = true;
                if (pending === 0) resolve({ mainPath, overlayPath });
            });
            zipfile.on('error', reject);
        });
    });
}
