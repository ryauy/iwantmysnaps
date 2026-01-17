# iwantmysnaps 📸

**iwantmysnaps** is a local tool that repairs and organizes your Snapchat Memories export.

Snapchat exports often split your memories into disjointed files—separating the main photo/video from its date, location, and caption overlay. This leaves you with a messy folder of raw files that don't look like your original snaps.

**iwantmysnaps** fixes this by processing everything on your computer, merging overlays back onto your photos, and restoring the correct metadata so they appear correctly in your gallery.

> **Privacy Note:** This tool runs 100% locally on your machine. Your private photos and videos are never uploaded to any server.

## ✨ Features

- **Overlay Merging**: Automatically detects and re-applies the caption, date, and location stickers onto your images and videos.
- **Metadata Restoration**: Writes the correct "Date Taken" and GPS location into the file's EXIF data so photos appear chronologically in Apple Photos, Google Photos, etc.
- **Smart Organization**: Sorts files into folders like `YYYY-MM` or `YYYY-MM-DD`.
- **Robust Recovery**: Automatically retries failed downloads and handles network interruptions gracefully.
- **Privacy First**: No cloud uploads. You run the server; you own the data.

## 🚀 Getting Started

### Prerequisites

- **[Node.js](https://nodejs.org/en)** (v18+) - Download LTS version
- **[Bun](https://bun.sh)** (recommended) or npm
- **FFmpeg** - `brew install ffmpeg` (Mac), `winget install ffmpeg` (Windows), or [download](https://ffmpeg.org)

### Installation

1. **Download the code:**
   ```bash
   git clone https://github.com/yourusername/iwantmysnaps.git
   cd iwantmysnaps
   ```
   Or download ZIP from GitHub and extract it.

2. **Install dependencies:**
   ```bash
   bun install
   # or: npm install
   ```

## 🛠 Usage

1. **Request your data from Snapchat:**
   - Go to [accounts.snapchat.com](https://accounts.snapchat.com) → "My Data"
   - Select "Export your Memories" and "Export JSON Files"
   - Download the `mydata_....zip` file when you receive the email
   - **Note:** These exports don't include "My Eyes Only" content. You'll need to add them back to your memories if you want them processed.

2. **Start the application:**
   ```bash
   bun dev
   # or: npm run dev
   ```
   Keep the terminal open, then open [http://localhost:3000](http://localhost:3000) in your browser.

3. **Process your memories:**
   - Drag and drop your `mydata_....zip` file
   - Configure organization preferences
   - Click **Start Processing**


## ❓ Troubleshooting

- **Command not found:** Restart terminal after installing prerequisites
- **Port 3000 in use:** Close other apps or use `PORT=3001 bun dev`
- **FFmpeg not found:** Verify with `ffmpeg -version`, ensure it's in your PATH
- **Page won't load:** Keep `bun dev` running, use `http://localhost:3000` (not https)


## 🏗 Architecture

For developers interested in how the file processing, image compositing, and metadata injection works, please read [ARCHITECTURE.md](ARCHITECTURE.md).

## 🤝 Contributing

Contributions are welcome! Feel free to open issues, submit pull requests, or suggest improvements.

## 📄 License

Non-Commercial License - See [LICENSE](LICENSE) for details.

This software is free for personal, non-commercial use. You may download, modify, and run it yourself, but commercial use, resale, and claiming authorship are prohibited.
