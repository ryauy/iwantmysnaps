"""Build a local Mac app. Signing and private Apple verification are explicit steps."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import platform
import plistlib
import shutil
import subprocess
import tempfile

HERE = Path(__file__).resolve().parent
PROJECT = HERE.parents[1]
VERSION = json.loads((PROJECT / "package.json").read_text())["version"]
NODE = "node-v22.23.3-darwin-arm64"
X264 = "b35605ace3ddf7c1a5d67a2eb553f034aef41d55"
SOURCES = {
    "node.tar.xz": (f"https://nodejs.org/dist/v22.23.3/{NODE}.tar.xz",
                    "72d5d8832b41c9d9646197af614ffd751406ea4d215060eb91b98864e1919a3e"),
    "ffmpeg.tar.xz": ("https://ffmpeg.org/releases/ffmpeg-9.1.tar.xz",
                      "1a4d394ae63d190a526cd052eb4415c156b5c5e2df37efab41a7de0b8fde2433"),
    "x264.tar.gz": (f"https://code.videolan.org/videolan/x264/-/archive/{X264}/x264-{X264}.tar.gz",
                    "cd71a7515b0e9a012e1ac9b1f8415bebcaf6fc97d4db32286642ac4c0fbe24f9"),
    "pkgconf.tar.xz": ("https://distfiles.ariadne.space/pkgconf/pkgconf-3.0.11.tar.xz",
                       "d0cd841bc8e55b9da888106c00dc256d05b7d1d8e5a46f4be4eb4c5125bd2dc4"),
}


def run(*args, **kwargs):
    subprocess.run(args, check=True, **kwargs)


def fetch(work):
    for name, (url, expected) in SOURCES.items():
        archive = work / name
        run("curl", "--fail", "--location", "--silent", "--show-error", "--proto", "=https",
            "--retry", "3", "--output", archive, url)
        if hashlib.sha256(archive.read_bytes()).hexdigest() != expected:
            raise ValueError(f"Unexpected checksum for {name}")
    run("tar", "-xf", "node.tar.xz", NODE + "/bin/node", NODE + "/LICENSE", cwd=work)
    run("codesign", "--verify", "--strict", work / NODE / "bin/node")
    run("/bin/bash", HERE / "media.sh", cwd=work)


def stage(work):
    # Never build inside a checkout containing personal My Data, previous
    # restores or .env files. Copy only app code and build configuration.
    source = work / "source"
    source.mkdir()
    files = subprocess.check_output(
        ["git", "ls-files", "-co", "--exclude-standard", "-z"], cwd=PROJECT
    ).decode().split("\0")
    for name in filter(None, files):
        path = PROJECT / name
        if not path.is_file():
            continue
        if name not in ("bun.lock", "package.json", "next.config.ts", "tsconfig.json", "postcss.config.mjs"):
            if Path(name).parts[0] not in {"app", "lib", "components"}:
                continue
            if path.suffix not in {".ts", ".tsx", ".ico", ".css"} or ".test." in name:
                continue
        if path.resolve() != path or not path.is_relative_to(PROJECT):
            raise ValueError("Refusing linked build input")
        (source / name).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(path, source / name)
    env = {key: os.environ[key] for key in ("HOME", "PATH", "TMPDIR", "LANG") if key in os.environ}
    env.update(NEXT_TELEMETRY_DISABLED="1", IWANT_DESKTOP_BUILD="1")
    if os.environ.get("IWANT_STATS_URL"):
        env["IWANT_STATS_URL"] = os.environ["IWANT_STATS_URL"]
    run("bun", "install", "--frozen-lockfile", "--ignore-scripts", cwd=source, env=env)
    run("bun", "run", "build", cwd=source, env=env)
    return source


def assemble(work, source, app):
    contents = app / "Contents"
    helpers = contents / "Helpers"
    mac = contents / "MacOS"
    resources = contents / "Resources"
    licenses = resources / "Licenses"
    web = resources / "web"
    modules = source / "node_modules"
    for directory in [helpers, mac, licenses]:
        directory.mkdir(parents=True)
    info = dict(CFBundleName="iwantmysnaps", CFBundleExecutable="iwantmysnaps",
                CFBundleIdentifier="com.ryauy.iwantmysnaps", CFBundlePackageType="APPL",
                CFBundleIconFile="AppIcon", CFBundleInfoDictionaryVersion="6.0",
                CFBundleShortVersionString=VERSION, CFBundleVersion=VERSION,
                CFBundleDevelopmentRegion="en", LSMinimumSystemVersion="14.0",
                LSApplicationCategoryType="public.app-category.photography",
                NSHighResolutionCapable=True, NSAppTransportSecurity=dict(NSAllowsLocalNetworking=True))
    (contents / "Info.plist").write_bytes(plistlib.dumps(info))
    run("xcrun", "swiftc", "-O", "-parse-as-library", "-warnings-as-errors",
        "-target", "arm64-apple-macosx14.0", HERE / "App.swift", HERE / "Engine.swift",
        "-o", mac / "iwantmysnaps")
    shutil.copyfile(HERE / "icon.mjs", source / "icon.mjs")
    run("node", "icon.mjs", work / "AppIcon.iconset", cwd=source)
    run("iconutil", "-c", "icns", work / "AppIcon.iconset", "-o", resources / "AppIcon.icns")
    # Copy the traced production dependencies, including relative sharp links.
    shutil.copytree(source / ".next/standalone", web, symlinks=True)
    shutil.copytree(source / ".next/static", web / ".next/static")
    shutil.copyfile(HERE / "lifetime.mjs", web / "lifetime.mjs")
    perl = modules / "exiftool-vendored.pl/bin"
    shutil.copytree(perl / "lib", resources / "exiftool/bin/lib")
    shutil.copyfile(perl / "exiftool", resources / "exiftool/bin/exiftool")
    shutil.copyfile(perl / "LICENSE", licenses / "Image-ExifTool.txt")
    shutil.copyfile(work / NODE / "bin/node", helpers / "node")
    for name in ["ffmpeg", "ffprobe"]:
        shutil.copyfile(work / "prefix/bin" / name, helpers / name)
    for name, license_path in {
        "Node": work / NODE / "LICENSE", "FFmpeg": work / "ffmpeg-9.1/COPYING.GPLv2",
        "x264": work / ("x264-" + X264) / "COPYING", "ExifTool": modules / "exiftool-vendored.pl/LICENSE",
        "libvips": modules / "@img/sharp-darwin-arm64/LICENSE",
    }.items():
        shutil.copyfile(license_path, licenses / (name + ".txt"))
    notices = []
    for package in json.loads((source / "package.json").read_text())["dependencies"]:
        for path in sorted((modules / package).glob("LICENSE*")):
            if path.is_file():
                notices += [package, path.read_text(errors="replace")]
    (licenses / "Packages.txt").write_text("\n\n".join(notices))
    (licenses / "Sources.txt").write_text("\n".join(url for url, _ in SOURCES.values()) + "\n")
    shutil.copyfile(HERE / "media.sh", licenses / "media-build.txt")
    run("xattr", "-cr", app)
    # Normalize permissions even when packaging with umask 077.
    for path in [app, *app.rglob("*")]:
        if path.name.startswith((".env", "mydata~")) or path.name in {"memories_output", "extracted_data"}:
            raise ValueError("Unexpected local data in package")
        if path.is_symlink():
            if not path.resolve(strict=True).is_relative_to(app) or Path(os.readlink(path)).is_absolute():
                raise ValueError(f"External link in bundle: {path}")
            continue
        executable = path.parent in (helpers, mac) or path.name == "exiftool" or path.is_dir()
        path.chmod(0o755 if executable else 0o644)


def sign(app, identity):
    def seal(path, *extra):
        run("codesign", "--force", "--sign", identity,
            *(["--options", "runtime", "--timestamp"] if identity != "-" else []), *extra, path)

    contents = app / "Contents"
    natives = sorted(contents.rglob("*.dylib")) + sorted(contents.rglob("*.node"))
    if not any(path.name.startswith("sharp-") for path in natives):
        raise ValueError("Sharp is missing")
    machos = [*natives, *sorted((contents / "Helpers").iterdir()), contents / "MacOS/iwantmysnaps"]
    for path in machos:
        run("lipo", "-verify_arch", "arm64", path)
        deps = subprocess.check_output(["otool", "-L", path], text=True)
        for line in deps.splitlines()[1:]:
            if not line.strip().startswith(("/usr/lib/", "/System/Library/", "@")):
                raise ValueError("External dependency: " + line)
        if path.name == "node":
            seal(path, "--entitlements", HERE / "node.entitlements")
        elif path.parent.name != "MacOS":
            seal(path)
        if path.parent.name != "MacOS":
            run("codesign", "--verify", "--strict", path)
    seal(app)
    run("codesign", "--verify", "--deep", "--strict", "--verbose=2", app)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=PROJECT / "build/mac/iwantmysnaps.app")
    parser.add_argument("--identity", default="-", help="Developer ID Application identity (default: ad hoc)")
    args = parser.parse_args()
    if platform.system() != "Darwin" or platform.machine() != "arm64":
        parser.error("Build on an Apple silicon Mac with Xcode.")
    if args.identity != "-" and not args.identity.startswith("Developer ID Application: "):
        parser.error("Use a Developer ID Application identity.")
    output = args.output.resolve()
    if output.exists() or output.name != "iwantmysnaps.app":
        parser.error("Choose an unused path ending in iwantmysnaps.app")
    with tempfile.TemporaryDirectory(prefix="iws-build-", dir="/private/tmp") as tmp:
        work = Path(tmp)
        fetch(work)
        source = stage(work)
        app = work / output.name
        assemble(work, source, app)
        sign(app, args.identity)
        output.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(app, output)
    print(output)


if __name__ == "__main__":
    main()
