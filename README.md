# iwantmysnaps 📸

**iwantmysnaps** is a private, local tool that repairs and organizes your Snapchat Memories export.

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

- **[Node.js](https://nodejs.org/en)** (v18 or higher)
- **[Bun](https://bun.com/)** (recommended) or **npm**
- **FFmpeg** (Required for video processing)
  - *Mac:* `brew install ffmpeg`
  - *Windows:* `winget install ffmpeg` or download from [ffmpeg.org](https://ffmpeg.org)

### Installation

1. **Clone the repository:**
   ```bash
   git clone https://github.com/yourusername/iwantmysnaps.git
   cd iwantmysnaps
   ```

2. **Install dependencies:**
   ```bash
   bun install
   # or
   npm install
   ```

## 🛠 Usage

### 1. Request Your Data
1. Go to [accounts.snapchat.com](https://accounts.snapchat.com) and log in.
2. Click **"My Data"**.
3. Select **only** "Export your Memories" and "Export JSON Files".
4. Wait for the email from Snapchat and download the `mydata_....zip` file.

### 2. Run the Tool
Start the development server:

```bash
bun dev
# or
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### 3. Process Your Memories
1. Drag and drop your `mydata_....zip` file into the web interface.
2. Configure your organization preferences (e.g., group by month).
3. Click **Start Processing**.

Your repaired memories will be saved to the `memories_output` folder in the project directory.

## ⚡ Performance Tuning

The default concurrency limit is **5**, which is safe for most machines. You can adjust this in `lib/config.ts` if you want to speed up processing on powerful hardware.

| Hardware | Recommended Concurrency | Notes |
|----------|------------------------|-------|
| **Low End** (8GB RAM) | 3 - 5 | Default. Prevents system slowdowns. |
| **Mid Range** (16GB RAM) | 8 - 12 | Good balance of speed and usability. |
| **High End** (24GB+ RAM) | 15 - 25 | Maximum throughput. May cause fans to spin up. |

> **Note:** Video processing uses significant CPU. If you have mostly videos, stick to lower values (close to your CPU core count).

## 🏗 Architecture

For developers interested in how the file processing, image compositing, and metadata injection works, please read [ARCHITECTURE.md](ARCHITECTURE.md).

## 📄 License

MIT
