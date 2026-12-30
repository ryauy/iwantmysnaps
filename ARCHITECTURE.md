# Architecture

The Next.js app serves a React interface and local Node.js routes. Both start scripts bind to the loopback interface. The browser keeps the current session ID and settings in memory. Closing the tab loses that UI state.

## Desktop

The [Mac build](desktop/README.md) embeds the standalone Next.js output in an AppKit window. It starts Node on an ephemeral IPv4 loopback port with a fresh private temporary directory and a system-only executable search path. Before setting an in-memory HTTP-only cookie, the window checks the server’s token digest at `GET /api/desktop`. The data routes check the cookie, host and any supplied origin. The desktop build disables bulk cleanup. The two external links open outside the app.

The macOS folder panel writes the destination to the selected session. Web requests cannot supply it. A failed folder copy leaves the ZIP available. A native Save dialog streams the archive to disk and reports success only after the final file is in place. The window guards an in-progress export and unsaved ZIP-only results. On quit, the app terminates the processor and cleans its own temporary directory. A pipe lets the processor detect a lost parent.

The [Windows build](desktop/windows/README.md) packages the same interface and routes with the x64 Sharp binding, DLLs, Node, ExifTool and media tools. Its portable launcher extracts into a new user-only temporary directory. A WinForms window hosts a private WebView2 profile. An origin-checked message handler serves the same dialog requests as the Mac window. A Windows job object owns the Node process and its helpers. The launcher removes its working directory after the window closes.

## Input and matching

1. The browser streams each selected file to `POST /api/upload`. Subsequent parts send the first response’s session ID in `X-Session-Id`. A partial upload stays out of the index until the stream finishes.
2. `POST /api/analyze` opens the session’s ZIP files with yauzl. `lib/zip.ts` indexes main media and overlays by ID, even across directories and ZIP parts. It rejects conflicting duplicate entries and checks CRCs while reading. Entries never supply filesystem paths.
3. `lib/history.ts` reads JSON and HTML histories. Structured fields take priority. Repeated media IDs collapse across lists, while distinct entries from either source survive. Missing links are valid for bundled media.
4. `lib/match.ts` matches by ID and media type first. For rows without IDs, it compares UTC seconds from extended ZIP timestamps. A DOS-only entry widens only the two-second interval it can match. Files sharing an interval need enough history rows and one unambiguous time and location. Repeated copies of an ID can have different timestamps. Each copy can explain a row, but the earliest clear match supplies the saved date. Extra identical rows without download links count separately from unmatched entries. Ambiguous files retain their day and ID in the filename.
5. The analysis counts only media files or rows with usable links. The size estimate uses uncompressed media and overlay sizes, with a rough allowance for remote files. Re-encoding and temporary copies can change disk requirements.

## Processing and output

`GET /api/process` streams server-sent events. The interface uses one worker normally and five in high speed mode. Within the local process, requests for the same session wait for the previous writer to release its files. On resume the server checks saved files and previous failures. Finishing early reads the saved results without starting new work.

- A matching ZIP entry takes precedence over the network. Linked histories can return a single media file or a ZIP containing a main file and an overlay. A failed direct download can fall back to the history link. Tests mock these responses.
- Sharp handles photo orientation, WebP or PNG overlays, and JPEG output. FFprobe reads video dimensions and display rotation. FFmpeg composites the full caption canvas and copies audio. A damaged overlay produces a warning and the original media can still be recovered.
- ExifTool writes capture times with the browser time zone, UTC QuickTime dates and available GPS tags. A latitude and longitude of zero together are treated as missing. Either coordinate alone can be zero. Uncertain history matches skip tagging.
- Each worker stages its files privately, then moves the completed result into `processed/`. Optional copies use exclusive creation in the selected desktop folder or, when running from source, `memories_output/`. An existing backup keeps its name and contents. Local copy failures leave the downloadable result intact.
- `HEAD /api/download` checks availability. `GET /api/download` streams a ZIP through archiver only when at least one media file is present. `GET /api/errors` returns the last list of skipped files.

## Temporary data

Sessions live in `os.tmpdir()/exportsnaps/<session-id>/`. Uploaded ZIPs, histories and the normalized `memories.json` can include private media or signed links. `issues.json` records per-file issues for resume.

The results screen keeps working files available for repeat ZIP saves. **Start over** calls `POST /api/cleanup` for just that session. The local server returns 409 while it is streaming a ZIP from that session. Native saves confirm success after writing the file. A browser download request cannot confirm that the user saved the ZIP, so the browser asks before discarding the results. Quitting a desktop app clears its working directory. Abandoned browser sessions can remain in the system temporary directory.

## Desktop usage stats

The desktop window notifies its authenticated loopback processor at `POST /api/stats` when the interface loads and when a native ZIP save succeeds. Release packages automatically send basic usage reports to a build-time HTTPS endpoint. Source builds omit it by default. There is no settings screen or background service.

The processor keeps two local flags and a retry queue in `iwantmysnaps/usage.sqlite` under Application Support on Mac or Local AppData on Windows. First open and first save are counted once per local profile, including across updates. Resetting the local data can count a profile again. Each report gets an independent random receipt. No stable user or device identifier is sent.

Test mode skips restore reports. A completed folder copy counts immediately. A ZIP-only restore counts after a successful native save. If a saved ZIP recovers files that missed the folder, it updates the same receipt. Cancellation, repeat saves and old retries cannot add another restore. The queue holds up to 32 reports and drops entries older than seven days on the next flush. Reports go directly to the configured endpoint without cookies or redirects. The app never waits on the network for stats before returning results.

## Checks

Use `bun run test --run`, `bun run lint`, `bunx tsc --noEmit` and `bun run build`. The route tests read back generated downloads, including caption pixels, audio and video timestamps, QuickTime metadata, failure cases and recovery. FFmpeg and FFprobe must be on PATH.
