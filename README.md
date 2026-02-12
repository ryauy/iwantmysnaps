# iwantmysnaps 📸

**Problem**: When Snapchat exports your memories, it splits them into separate files—your photos lose their caption overlays, dates, and location metadata. 

**Solution**: using **iwantmysnaps** to download your memories (gives you a folder of all your memories correctly)

> **Privacy:** Everything runs on your computer. Your photos never leave your machine.

## ✨ What it does

- Merges captions, dates, and location stickers back onto your photos
- Restores correct dates so photos appear in order in your gallery
- Organizes files into date-based folders
- Works completely offline—no internet required after setup

## 📷 Preview

| | |
|:---:|:---:|
| ![Step 1](public/image1.png) | ![Step 2](public/image2.png) |
| ![Step 3](public/image3.png) | |

## 🚀 Quick Start

### What you need

- **Node.js** ([download here](https://nodejs.org/en)) - Get the LTS version
- **Bun** ([download here](https://bun.sh)) or npm (comes with Node.js)
- **FFmpeg** - Install with:
  - Mac: `brew install ffmpeg`
  - Windows: `winget install ffmpeg` or [download](https://ffmpeg.org)

### Setup

1. **Download this project:**
   - [Download ZIP](https://github.com/ryauy/iwantmysnaps/archive/refs/heads/main.zip) and extract it
   - Or use git: `git clone https://github.com/ryauy/iwantmysnaps.git`

2. **Open terminal in the project folder and run:**
   ```bash
   bun install
   ```
   (If you don't have Bun, use `npm install` instead)

### Using the tool

1. **Get your Snapchat data:**
   - Visit [accounts.snapchat.com](https://accounts.snapchat.com) → "My Data"
   - Request "Export your Memories" and "Export JSON Files"
   - Download the zip file when Snapchat emails it to you
   - *Note: "My Eyes Only" content isn't included in exports*

2. **Start the app in that same terminal:**
   ```bash
   bun dev
   ```
   (Or `npm run dev` if using npm)

3. **Open your browser to [http://localhost:3000](http://localhost:3000)**

4. **Process your memories:**
   - Drag and drop your Snapchat zip file
   - Choose how you want files organized
   - Click **Start Processing**

## ❓ Having issues?

- **"Command not found"** → Restart your terminal after installing Node.js/Bun
- **Port 3000 is busy** → Close other apps or run `PORT=3001 bun dev` instead
- **FFmpeg error** → Make sure FFmpeg is installed and restart your terminal
- **Page won't load** → Make sure `bun dev` is still running in your terminal
- If none work, maybe there's a bug--make an [issue](https://github.com/ryauy/iwantmysnaps/issues) on GitHub or contact [me](mailto:ryandnguy@gmail.com)!

## 🏗 For Developers

Contributions are welcome! Feel free to open issues, submit pull requests, or suggest improvements.

Technical details available in [ARCHITECTURE.md](ARCHITECTURE.md)

## 📄 License

Non-Commercial License - See [LICENSE](LICENSE) for details.

This software is free for personal, non-commercial use. You may download, modify, and run it yourself, but commercial use, resale, and claiming authorship are prohibited.

## 🔍 Keywords

snapchat memories, snapchat export, snapchat data export, restore snapchat photos, fix snapchat exports, merge snapchat captions, snapchat metadata, snapchat location data, snapchat photo dates, snapchat backup tool, offline snapchat tool, privacy-first snapchat, snapchat memories recovery, snapchat export repair, snapchat captions missing, snapchat dates wrong, snapchat location lost, snapchat data recovery, local snapchat processing, snapchat memories organizer