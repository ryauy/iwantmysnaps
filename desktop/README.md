# Desktop packages

Source builds omit usage reporting by default. Official releases set `IWANT_STATS_URL` to an HTTPS collector ending in `/v1` at build time. This address is public in the binary. Never include credentials. Configured builds report usage automatically. See [usage stats](../ARCHITECTURE.md#desktop-usage-stats).

## Mac

Build on Apple silicon with Xcode, Python 3.10+, Bun and Node 22.12 or newer. Run the commands from a Git checkout. The build copies the current app source into a clean temporary directory, installs the frozen dependencies, fetches checksum-pinned inputs and builds FFmpeg and FFprobe without Homebrew libraries. The runtime uses macOS WebKit and system Perl. There’s no user-side development setup.

```sh
bun run mac:build
bun run mac:check
```

This creates an ad hoc signed `build/mac/iwantmysnaps.app` for local testing. Use `--output path/to/iwantmysnaps.app` on the build command and pass that path to the check command when testing another build. Choose a new output path each time.

The check requires independent FFmpeg and ExifTool installations on the **build machine**. It launches a copy of the packaged engine in a sandbox that denies outgoing network access and access to the checkout, Homebrew, NVM and Bun. It imports a synthetic two-part export, compares the chosen folder with the ZIP, decodes every captioned frame, checks audio and metadata, and verifies cleanup and the code signature.

Also open the app itself. Try selecting both ZIP parts, dropping them, cancelling each picker, changing the selection, and restoring into a folder with existing files. Pause and resume a batch. Check the saved files in Finder and confirm a cancelled ZIP save still prompts before quitting if there’s no local copy.

### Private Apple verification

Select the intended Developer ID Application certificate and an existing notarytool Keychain profile for the same team. The release command submits the app and disk image to Apple and staples both tickets. It never publishes to GitHub.

```sh
export SIGNING_IDENTITY="Developer ID Application: Your Name (TEAMID)"
export NOTARY_PROFILE="your-keychain-profile"
bun run mac:build --identity "$SIGNING_IDENTITY" --output build/release/iwantmysnaps.app
bun run mac:release build/release/iwantmysnaps.app
```

The signed `iwantmysnaps.dmg` appears beside the app. The release check mounts it read-only, verifies the Applications shortcut, runs Gatekeeper assessments, then checks a fresh copy of the mounted app. If Apple needs more time, the command prints the submission ID for `xcrun notarytool info` and `xcrun notarytool log`. Keep credentials and submission records outside the repository.

### Release files

Keep the filename `iwantmysnaps.dmg` stable when attaching a verified disk image to a GitHub Release. The permanent download path is `https://github.com/ryauy/iwantmysnaps/releases/latest/download/iwantmysnaps.dmg` once a public release contains that asset. Source URLs and the media build options are included in the app’s `Contents/Resources/Licenses` directory.

## Windows

Run the Windows packaging script from a clean checkout on Windows 11 x64. It builds a single portable EXE. See the [Windows guide](windows/README.md) for prerequisites and a test that operates the packaged window with two generated ZIP parts.

```powershell
bun desktop/windows/build.mjs
```
