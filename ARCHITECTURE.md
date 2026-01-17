# Architecture & Technical Design

## Tech Stack

- **Framework**: Next.js 16 (App Router)
- **Language**: TypeScript
- **Styling**: Tailwind CSS
- **UI**: Radix UI primitives
- **Image Processing**: Sharp
- **Video Processing**: fluent-ffmpeg
- **Metadata**: ExifTool (via `exiftool-vendored`)
- **Zip**: yauzl (reading), archiver (creation)

## Project Structure

- `app/api/`: API routes
  - `upload/`: File upload, creates session
  - `analyze/`: Extract memory stats, validate structure
  - `process/`: Core processing pipeline (SSE stream)
  - `download/`: Stream ZIP archive
  - `cleanup/`: Session cleanup
  - `errors/`: Error log retrieval
- `app/components/`: UI components
- `lib/`: Utilities
  - `processor.ts`: Core memory processing
  - `image-processing.ts`: Image/video merging
  - `metadata.ts`: EXIF writing
  - `zip.ts`: ZIP handling
  - `downloader.ts`: File download with retries
  - `cleanup.ts`: Session cleanup
  - `config.ts`: Configuration
  - `utils.ts`: Helpers

## Workflow

1. **Upload**: Creates session, stores file
2. **Analyze**: Extracts stats, validates structure
3. **Configure**: User sets options (timezone, limits, organization)
4. **Process**: Transforms memories with real-time SSE updates
5. **Download**: Streams ZIP or saves locally

## Session Management

- Each upload creates UUID session in `os.tmpdir()/exportsnaps/{sessionId}/`
- Directory structure: `memories.json`, `upload.zip`, `processed/`, `errors.json`
- Auto-cleanup after 1 hour (configurable)
- Manual cleanup via `/api/cleanup`

## Processing Pipeline

### Initialization
- Parse `memories.json`
- Index uploaded ZIP for O(1) lookups

### Parallel Processing
- `p-limit` with concurrency 4 (configurable)
- Supports pause/resume via offset tracking
- Prevents HTTP 429 errors

### Per-Memory Stages

1. **Resolution**: Generate unique filename from date
   - Cache directory paths to minimize I/O
2. **Retrieval**: 
   - Extract from uploaded ZIP (if available)
   - Or download from Snapchat AWS (with retry/backoff)
3. **Extraction**: Unzip if needed (separate media + overlay)
4. **Compositing**: 
   - Images: `sharp` composite overlay
   - Videos: `fluent-ffmpeg` merge overlay
   - Fallback to original on failure
5. **Metadata**: Write date/GPS via `exiftool`
6. **Output**: Write to temp, optionally copy to local
7. **Cleanup**: Delete temp files immediately
8. **Error Tracking**: Collect errors, write to `errors.json`
