# Run from source

The [Mac and Windows downloads](README.md) include the tools needed to restore Memories. These steps are for developing the app or running it in a local browser.

Install [Node.js](https://nodejs.org/) 22.12 or later, [Bun](https://bun.sh/) and [FFmpeg](https://ffmpeg.org/download.html) with FFprobe. Check that `ffmpeg -version` and `ffprobe -version` both work in your terminal.

```sh
git clone https://github.com/ryauy/iwantmysnaps.git
cd iwantmysnaps
bun install --frozen-lockfile
bun run dev
```

Open [127.0.0.1:3000](http://127.0.0.1:3000) and keep the terminal running. If that port is busy, use the local address shown at startup.

In the browser, select all ZIP parts at once and click **start processing**. Keep the tab open. Local copies go to `memories_output/` inside the project. You can also choose **download ZIP**. Check that your download finished before choosing **start over**, which removes the working copies for this export.

## Check changes

```sh
bun run lint
bun run test --run
bun run build
bun run tsc --noEmit
```

The tests generate photos, videos and ZIPs in temporary folders and simulate remote downloads. The two small ZIPs under `desktop/windows/fixtures/` are synthetic examples for the Windows test.

See [how the app works](ARCHITECTURE.md), [Mac packaging](desktop/README.md) and [Windows packaging](desktop/windows/README.md).
