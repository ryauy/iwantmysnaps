# Architecture & Technical Design

This document outlines the technical architecture of **iwantmysnaps**, detailing the processing pipeline, project structure, and technology stack.

## Tech Stack

- **Framework**: [Next.js 16](https://nextjs.org/) (App Router)
- **Language**: TypeScript
- **Styling**: Tailwind CSS
- **UI Components**: [Radix UI](https://www.radix-ui.com/) primitives (collapsible, label, progress, separator, switch, slot)
- **Icons**: [Lucide React](https://lucide.dev/)
- **Image Processing**: [Sharp](https://sharp.pixelplumbing.com/) - High-performance Node.js image processing.
- **Video Processing**: [fluent-ffmpeg](https://github.com/fluent-ffmpeg/node-fluent-ffmpeg) - Video processing and transcoding.
- **Metadata**: [ExifTool](https://exiftool.org/) (via `exiftool-vendored`) - Industry standard for reading/writing metadata.
- **Zip Handling**: 
  - [yauzl](https://github.com/thejoshwolfe/yauzl) - Yet Another Unzip Library for non-blocking ZIP file reading.
  - [archiver](https://github.com/archiverjs/node-archiver) - Streaming zip archive creation.

## Project Structure

The project is a standard Next.js application with a focus on local file processing APIs.

- `app/`: Next.js application logic (UI and API routes).
  - `api/upload/`: Handles file uploads (JSON, HTML, or ZIP) and creates session directories.
  - `api/analyze/`: Analyzes uploaded files to extract memory statistics and validate structure.
  - `api/process/`: Core logic for the event stream processing.
  - `api/download/`: Streams processed files as a ZIP archive for download.
  - `components/`: React UI components (Dropzone, ConfigurationForm, ProgressDashboard, DownloadCard).
  - `page.tsx`: Main application UI with multi-step workflow.
- `components/ui/`: Reusable UI component library (button, card, input, label, progress, separator, switch).
- `lib/`: Shared utility libraries.
  - `image-processing.ts`: Handles image merging using `sharp`.
  - `metadata.ts`: Handles EXIF writing using `exiftool-vendored`.
  - `zip.ts`: Optimized zip file handling.
  - `downloader.ts`: Stream-based file downloading.
  - `utils.ts`: Utility functions (session validation, filename generation, URL parsing, SSE formatting).
  - `utils.test.ts`: Unit tests for utility functions.

## Application Workflow

The application follows a multi-step workflow:

1. **Upload** (`/api/upload`): User uploads a file (memories_history.json, HTML export, or ZIP backup). Creates a session directory and stores the file.
2. **Analyze** (`/api/analyze`): Parses the uploaded file to extract memory statistics (total count, photos vs videos, size estimates) and validates structure.
3. **Configure**: User sets processing options (timezone, limit, save location, organization preferences).
4. **Process** (`/api/process`): Transforms memories through the processing pipeline with real-time progress updates via Server-Sent Events.
5. **Download** (`/api/download`): Streams the processed files as a ZIP archive, or saves locally based on configuration.

## Processing Pipeline

The core functionality resides in the API (`/api/process`), which handles the transformation through a streamed response (Server-Sent Events) to provide real-time feedback to the UI.

### 1. Initialization
- Creates a temporary session directory to store intermediate files.
- Loads and parses the `memories_history.json` file from the input.
- Indexes the uploaded ZIP file (if applicable) for O(1) entry lookups.

### 2. Sequential Processing (Optimization)
- Uses a robust sequential loop to process memories one by one.
- This prevents race conditions during Pause/Resume (which caused files to be skipped) and avoids HTTP 429 "Too Many Requests" errors from external APIs.
- Supports precise state tracking for "Stop" and "Resume" functionalities.

### 3. Per-Memory Stages
The pipeline for each individual memory follows these steps:

1.  **Resolution**: Determines the unique filename based on the memory's date (e.g., `2023-01-01_12-00-00.jpg`).
    - *Optimization*: Caches created directory paths to minimize file system I/O when organizing thousands of files.
2.  **Retrieval**:
    - *Strategy A*: Extracts directly from the uploaded backup ZIP if the file exists locally.
    - *Strategy B*: Downloads the raw file from Snapchat's AWS servers using the signed URL provided in the JSON data.
      - *Robustness*: Implements automatic retries with backoff for network timeouts, 50x errors, and connection resets.
3.  **Extraction**: If the source is a ZIP (common for memories with overlays), it unzips the container to separate the raw media (JPG/MP4) from the overlay (PNG).
4.  **Compositing**: If an overlay exists, `sharp` is used to composite the transparent PNG overlay onto the base image.
5.  **Metadata Injection**: Uses `exiftool` to write the original capture date and GPS coordinates into the file's EXIF tags. This ensures proper sorting in photo apps like Google Photos, Apple Photos, or iCloud.
6.  **Cleanup**: Immediately deletes temporary chunks and intermediate files to keep disk usage low during large exports.
