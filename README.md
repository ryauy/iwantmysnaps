# iwantmysnaps 📸

**iwantmysnaps** is a private, local tool that repairs and organizes your Snapchat Memories export.

Snapchat exports often split your memories into disjointed files—separating the main photo/video from its date, location, and caption overlay. This leaves you with a messy folder of raw files that don't look like your original snaps.

**iwantmysnaps** fixes this by processing everything on your computer, merging overlays back onto your photos, and restoring the correct metadata so they appear correctly in your gallery.

> **Privacy Note:** This tool runs 100% locally on your machine. Your private photos and videos are never uploaded to any server.

## ✨ Features

- **Overlay Merging**: Automatically detects and re-applies the caption, date, and location stickers onto your images and videos.
- **Metadata Restoration**: Writes the correct "Date Taken" and GPS location into the file's EXIF data.
  - *Result:* Photos appear in the correct chronological order in Apple Photos, Google Photos, etc.
- **Smart Organization**: Sorts files into folders like `YYYY-MM` or `YYYY-MM-DD`.
- **Robust Recovery**: Automatically retries failed downloads and handles network interruptions gracefully.
- **Privacy First**: No cloud uploads. You run the server; you own the data.

## 🚀 Getting Started

### Prerequisites

- **Node.js** (v18 or higher)
- **Bun** (recommended) or **npm**
- **FFmpeg** (Required for video processing)
  - *Mac:* `brew install ffmpeg`
  - *Windows:* `winget install ffmpeg` or download from [ffmpeg.org](https://ffmpeg.org)

### Installation

1. Clone the repository:
   ```bash
   git clone https://github.com/yourusername/iwantmysnaps.git
   cd iwantmysnaps
   ```

2. Install dependencies:
   ```bash
   bun install
   # or
   npm install
   ```

### Usage

1. **Request Your Data**:
   - Go to [accounts.snapchat.com](https://accounts.snapchat.com).
   - Click "My Data".
   - Select **only** "Export your Memories" and "Export JSON Files".
   - Download the `mydata_....zip` file when it's ready.

2. **Run the Tool**:
   ```bash
   bun dev
   # or
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) in your browser.

3. **Process**:
   - Drag and drop your `mydata_....zip` file into the app.
   - Configure your organization preferences (e.g., group by month).
   - Click **Start Processing**.

Your repaired memories will be saved to the `memories_output` folder in the project directory.

## 🛠 Troubleshooting

- **Large Exports**: If your export is massive (10GB+), ensure you have enough free disk space for temporary extraction.
- **Missing Overlays**: Very old snaps might not have overlay data preserved by Snapchat. These will be processed as standard images.

## 🏗 Architecture

For developers interested in how the file processing, image compositing, and metadata injection works, please read [ARCHITECTURE.md](ARCHITECTURE.md).

## License

MIT
