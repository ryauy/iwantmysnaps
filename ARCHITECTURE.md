# Architecture & Technical Design

This document outlines the technical architecture of **iwantmysnaps**, detailing the processing pipeline, project structure, and technology stack.

## Tech Stack

- **Framework**: [Next.js 16](https://nextjs.org/) (App Router)
- **Language**: TypeScript
- **Styling**: Tailwind CSS
- **Image Processing**: [Sharp](https://sharp.pixelplumbing.com/) - High-performance Node.js image processing.
- **Metadata**: [ExifTool](https://exiftool.org/) (via `exiftool-vendored`) - Industry standard for reading/writing metadata.
- **Zip Handling**: [yauzl](https://github.com/thejoshwolfe/yauzl) - Yet Another Unzip Library for non-blocking ZIP file reading.

## Project Structure

The project is a standard Next.js application with a focus on local file processing APIs.

- `app/`: Next.js application logic (UI and API routes).
  - `api/process/`: Core logic for the event stream processing.
  - `components/`: React UI components.
- `lib/`: Shared utility libraries.
  - `image-processing.ts`: Handles image merging using `sharp`.
  - `metadata.ts`: Handles EXIF writing using `exiftool-vendored`.
  - `queue.ts`: Concurrency control.
  - `zip.ts`: Optimized zip file handling.
  - `downloader.ts`: Stream-based file downloading.

## Processing Pipeline

The core functionality resides in the API (`/api/process`), which handles the transformation through a streamed response (Server-Sent Events) to provide real-time feedback to the UI.

### 1. Initialization
- Creates a temporary session directory to store intermediate files.
- Loads and parses the `memories_history.json` file from the input.
- Indexes the uploaded ZIP file (if applicable) for O(1) entry lookups.

### 2. Concurrency Control
- Uses `p-limit` to process memories in parallel (default: 5 concurrent workers).
- This ensures the process maximizes throughput without overwhelming network bandwidth or CPU resources.

### 3. Per-Memory Stages
The pipeline for each individual memory follows these steps:

1.  **Resolution**: Determines the unique filename based on the memory's date (e.g., `2023-01-01_12-00-00.jpg`).
2.  **Retrieval**:
    - *Strategy A*: Extracts directly from the uploaded backup ZIP if the file exists locally.
    - *Strategy B*: Downloads the raw file from Snapchat's AWS servers using the signed URL provided in the JSON data.
3.  **Extraction**: If the source is a ZIP (common for memories with overlays), it unzips the container to separate the raw media (JPG/MP4) from the overlay (PNG).
4.  **Compositing**: If an overlay exists, `sharp` is used to composite the transparent PNG overlay onto the base image.
5.  **Metadata Injection**: Uses `exiftool` to write the original capture date and GPS coordinates into the file's EXIF tags. This ensures proper sorting in photo apps like Google Photos, Apple Photos, or iCloud.
6.  **Cleanup**: Immediately deletes temporary chunks and intermediate files to keep disk usage low during large exports.
