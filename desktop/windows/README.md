# Windows x64 portable build

Use a clean checkout in a short path on Windows 11 x64 with Bun. The tested build used Bun 1.5.0. From the project root, run

    bun desktop/windows/build.mjs

Copy just `desktop/windows/.work/iwantmysnaps.exe`. The build uses the x64 .NET Framework compiler, curl and tar included in Windows. It uses the frozen Bun lockfile, the shared app badge and Next standalone output. It needs internet for the initial dependencies and fonts. The build verifies pinned SHA-256 digests for Node, the WebView2 SDK and FFmpeg.

Next’s file tracing omits the Windows libvips DLLs. The build adds the complete Sharp binding and the ExifTool executable and support files. The Windows image processor disables the libvips cache so mapped WebP overlays can be deleted immediately after merging.

## Runtime

The unsigned EXE uses Windows’ .NET Framework and Evergreen WebView2. It expands into a private temporary folder on every launch. Allow about 410 MB plus room for inputs and working copies. The app starts the bundled Node runtime with a system-only PATH. It verifies its own loopback listener before opening an InPrivate WebView. Closing the window normally ends the helper processes and removes the temporary folder. A forced OS termination can leave temporary copies behind.

## Verify a build

Use a separate Windows PowerShell process on an English Windows desktop. Start from a short, writable scratch directory. In the example below, replace `C:\src` with your checkout path.

    powershell.exe -NoProfile -File C:\src\desktop\windows\verify.ps1 -Fixtures C:\src\desktop\windows\fixtures

The test checks the two synthetic ZIPs against their expected hashes, copies the EXE into a fresh folder, restricts PATH and drives its own window and native file dialogs. Leave that window alone until the test exits.

It checks unauthorized access, restores both parts to a Unicode path and compares the reopened archive with the individual files. It verifies GPS and dates, pixels on the photo and every rotated video frame, and AAC audio. A second run checks ZIP-only saving, cancellation, the quit warning and shutdown cleanup. The test keeps its synthetic results and package copy in the scratch directory.

The test uses a separate local profile. Builds configured for usage reporting automatically send synthetic test results when run. Use a test collector for these builds. Pass `-CheckUsage` to verify the first-open and first-save markers and access controls.
