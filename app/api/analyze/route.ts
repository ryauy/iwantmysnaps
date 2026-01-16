import { NextResponse } from 'next/server';
import { v4 as uuidv4 } from 'uuid';
import fs from 'fs-extra';
import path from 'path';
import os from 'os';
import yauzl from 'yauzl'; // Type only essentially, but needed for entry
import { getZipFile, readEntryToBuffer } from '@/lib/zip';
import { isValidSessionId } from '@/lib/utils';

// define rough structure of snapchat memory entry
interface MemoryEntry {
  'Date': string;
  'Media Type': string;
  'Location': string;
  'Download Link'?: string;
  'Headers'?: Record<string, string>;
  [key: string]: unknown;
}

function parseMemories(json: unknown): MemoryEntry[] {
    let memories: MemoryEntry[] = [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const obj = json as Record<string, any>;
    
    if (Array.isArray(obj['Saved Media'])) {
        memories = obj['Saved Media'];
    } else if (Array.isArray(obj)) {
        memories = obj;
    } else {
        const key = Object.keys(obj).find(k => Array.isArray(obj[k]) && obj[k].length > 0 && (obj[k][0]['Date'] || obj[k][0]['Media Type']));
        if (key) {
            memories = obj[key];
        }
    }
    
    // validate that memories are actually valid entries
    return memories.filter((m): m is MemoryEntry => {
        if (!m || typeof m !== 'object') return false;
        return typeof m['Date'] === 'string' && typeof m['Media Type'] === 'string';
    });
}

function parseHtmlMemories(html: string): MemoryEntry[] {
    const memories: MemoryEntry[] = [];
    
    if (!html || typeof html !== 'string') {
        return memories;
    }
    
    // regex to match table rows. 
    // matches: <td>date</td><td>type</td><td>location</td><td>...downloadmemories('url'...
    const rowRegex = /<tr>\s*<td>(.*?)<\/td>\s*<td>(.*?)<\/td>\s*<td>(.*?)<\/td>\s*<td>.*?downloadMemories\('([^']+)'/g;
    
    let match;
    while ((match = rowRegex.exec(html)) !== null) {
        const [, date, type, location, url] = match;
        
        // validate required fields
        if (!date || !type || !url) {
            continue; // skip invalid rows
        }
        
        memories.push({
            'Date': date.trim(),
            'Media Type': type.trim(),
            'Location': location ? location.replace('Latitude, Longitude: ', '').trim() : '',
            'Download Link': url.trim(),
            'Headers': { 'X-Snap-Route-Tag': 'mem-dmd' } // As seen in the HTML source
        });
    }
    return memories;
}

async function extractMemoriesFromZip(zipPath: string): Promise<MemoryEntry[]> {
    return new Promise((resolve, reject) => {
        let found = false;

        yauzl.open(zipPath, { lazyEntries: true }, (err, zipfile) => {
            if (err) return reject(err);
            if (!zipfile) return reject(new Error('Failed to open zip'));

            zipfile.on('entry', async (entry) => {
                if (found) {
                    zipfile.readEntry();
                    return;
                }

                if (entry.fileName.endsWith('memories_history.json')) {
                    found = true;
                    try {
                        const buffer = await readEntryToBuffer(zipfile, entry);
                        const content = buffer.toString('utf8');
                        let parsed: unknown;
                        try {
                            parsed = JSON.parse(content);
                        } catch (e) {
                            return reject(new Error('memories_history.json contains invalid JSON'));
                        }
                        resolve(parseMemories(parsed));
                    } catch (e) {
                        reject(e instanceof Error ? e : new Error('Failed to extract memories from zip'));
                    }
                } else if (entry.fileName.endsWith('memories_history.html')) {
                    found = true;
                    try {
                        const buffer = await readEntryToBuffer(zipfile, entry);
                        const content = buffer.toString('utf8');
                        resolve(parseHtmlMemories(content));
                    } catch (e) {
                        reject(e instanceof Error ? e : new Error('Failed to extract memories from HTML in zip'));
                    }
                } else {
                    zipfile.readEntry();
                }
            });

            zipfile.on('end', () => {
                if (!found) {
                    reject(new Error('Could not find memories_history.json or .html in ZIP'));
                }
            });

            zipfile.on('error', reject);
            zipfile.readEntry();
        });
    });
}

export async function POST(req: Request) {
  try {
    let body: unknown;
    try {
      body = await req.json();
    } catch (e) {
      return NextResponse.json({ error: 'Invalid JSON in request body' }, { status: 400 });
    }
    
    let memories: MemoryEntry[] = [];
    let sessionId = (body as Record<string, unknown>)?.sessionId as string | undefined;
    let fromZip = false;

    if (sessionId) {
        if (!isValidSessionId(sessionId)) {
            return NextResponse.json({ error: 'Invalid sessionId' }, { status: 400 });
        }
        // look for files in temp dir
        const tempDir = path.join(os.tmpdir(), 'exportsnaps', sessionId);
        const zipPath = path.join(tempDir, 'upload.zip');
        const jsonPath = path.join(tempDir, 'memories.json');
        const htmlPath = path.join(tempDir, 'memories.html');
        // legacy or manual upload check for memories_history.json
        const jsonHistoryPath = path.join(tempDir, 'memories_history.json');

        if (await fs.pathExists(zipPath)) {
            // it's a zip upload
            fromZip = true;
            try {
                memories = await extractMemoriesFromZip(zipPath);
                // write extracted json to disk for process step
                await fs.writeJson(jsonPath, memories);
            } catch (e) {
                console.warn('Could not find memories in zip, or parse error', e);
                return NextResponse.json({ error: 'Could not find memories_history.json or .html in the ZIP file.' }, { status: 400 });
            }
        } else if (await fs.pathExists(jsonPath)) {
             try {
                 const jsonData = await fs.readJson(jsonPath);
                 if (!Array.isArray(jsonData)) {
                     return NextResponse.json({ error: 'Invalid memories.json format: expected array' }, { status: 400 });
                 }
                 memories = jsonData;
             } catch (e) {
                 return NextResponse.json({ error: 'Failed to parse memories.json file' }, { status: 400 });
             }
        } else if (await fs.pathExists(jsonHistoryPath)) {
             try {
                 const jsonData = await fs.readJson(jsonHistoryPath);
                 memories = parseMemories(jsonData);
                 await fs.writeJson(jsonPath, memories);
             } catch (e) {
                 return NextResponse.json({ error: 'Failed to parse memories_history.json file' }, { status: 400 });
             }
        } else if (await fs.pathExists(htmlPath)) {
             try {
                 const html = await fs.readFile(htmlPath, 'utf-8');
                 memories = parseHtmlMemories(html);
                 await fs.writeJson(jsonPath, memories);
             } catch (e) {
                 return NextResponse.json({ error: 'Failed to parse memories.html file' }, { status: 400 });
             }
        }
    } else {
        // direct json content (legacy/fallback)
        sessionId = uuidv4();
        const tempDir = path.join(os.tmpdir(), 'exportsnaps', sessionId);
        await fs.ensureDir(tempDir);
        
        memories = parseMemories(body);
        if (memories.length) {
             await fs.writeJson(path.join(tempDir, 'memories.json'), memories);
        }
    }

    if (!memories.length) {
        return NextResponse.json({ error: 'Could not find memories array in JSON/HTML' }, { status: 400 });
    }

    const photos = memories.filter(m => m['Media Type'] === 'Image' || m['Media Type'] === 'PHOTO').length;
    const videos = memories.filter(m => m['Media Type'] === 'Video' || m['Media Type'] === 'VIDEO').length;
    
    // estimate size: photos ~2mb, videos ~10mb
    const totalBytes = (photos * 2 * 1024 * 1024) + (videos * 10 * 1024 * 1024);
    const totalSizeEstimate = (totalBytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB';

    return NextResponse.json({
      totalMemories: memories.length,
      photos,
      videos,
      totalSizeEstimate,
      sessionId,
      fromZip
    });

  } catch (error) {
    console.error('Analysis error:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json({ error: `Failed to analyze: ${errorMessage}` }, { status: 500 });
  }
}
