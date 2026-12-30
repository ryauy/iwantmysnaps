"""Verify a packaged restore. The inspector uses host FFmpeg. The app cannot."""
import argparse
import calendar
import hashlib
from io import BytesIO
import json
import os
from pathlib import Path
import secrets
import sqlite3
import signal
import socket
import struct
import subprocess as sp
import tempfile
import time
from urllib.error import HTTPError, URLError
from urllib.request import build_opener, ProxyHandler, Request
from uuid import uuid4
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

PROJECT = Path(__file__).resolve().parents[2]
BASE = "2024-03-15_21-15-"
PHOTO, VIDEO = BASE + "00.jpg", BASE + "02.mp4"


def fixtures(folder):
    def make(*args):
        sp.run(["ffmpeg", "-nostdin", "-v", "error", *args], cwd=folder, check=True, timeout=45)

    color = ["-f", "lavfi", "-i", "color=c=blue:s=240x320:d=1:r=10"]
    make(*color, "-frames:v", "1", "blue.jpg")
    make(*color, "-f", "lavfi", "-i", "sine=frequency=320:duration=1", "-c:v", "libx264",
         "-c:a", "aac", "-pix_fmt", "yuv420p", "blue.mp4")
    make("-display_rotation:v:0", "90", "-i", "blue.mp4", "-c", "copy", "rotate.mp4")
    make("-f", "lavfi", "-i", "color=black@0.0:s=240x320:d=1,format=rgba,"
         "drawbox=x=24:y=40:w=192:h=48:c=red@1:t=fill:replace=1", "-frames:v", "1", "overlay.png")
    rows = [{"Date": f"2024-03-16 01:15:0{i * 2} UTC", "Media Type": kind,
             "Location": "Latitude, Longitude: 37.77490, -122.41940",
             "Download Link": "", "Media Download Url": ""} for i, kind in enumerate(["Image", "Video"])]
    for index, (name, file) in enumerate([("first.zip", "blue.jpg"), ("second.zip", "rotate.mp4")]):
        prefix = "memories/2024-03-16_00000000-0000-4000-8000-00000000000" + str(index)
        with ZipFile(folder / name, "w", compression=ZIP_DEFLATED) as archive:
            if index == 0:
                archive.writestr("json/memories_history.json", json.dumps({"Saved Media": rows}))
            # Snap's local timestamps, not the fixture generation time, link these rows.
            stamp = (2024, 3, 16, 1, 15, index * 2)
            archive.writestr(ZipInfo(prefix + "-main" + Path(file).suffix, stamp), (folder / file).read_bytes())
            archive.writestr(ZipInfo(prefix + "-overlay.png", stamp), (folder / "overlay.png").read_bytes())


def verify_output(folder, output, archive):
    with ZipFile(BytesIO(archive)) as saved:
        assert sorted(saved.namelist()) == [PHOTO, VIDEO], saved.namelist()
        for name in [PHOTO, VIDEO]:
            assert saved.read(name) == (output / name).read_bytes()
    for name, width, height, count in [(PHOTO, 240, 320, 1), (VIDEO, 320, 240, 10)]:
        file = output / name
        decoded = sp.check_output(["ffmpeg", "-v", "error", "-i", file, "-pix_fmt", "rgb24",
                                   "-fps_mode", "passthrough", "-f", "rawvideo", "pipe:1"])
        size = width * height * 3
        assert len(decoded) == size * count
        for frame in range(count):
            red = frame * size + 3 * (width * (height // 5) + width // 2)
            blue = frame * size + 3 * (width * (height // 2) + width // 2)
            assert decoded[red] > 215 and decoded[red + 2] < 50
            assert decoded[blue + 2] > 215 and decoded[blue] < 50
        tags = json.loads(sp.check_output([
            "exiftool", "-j", "-n", "-DateTimeOriginal", "-OffsetTimeOriginal",
            "-GPSLatitude", "-GPSLongitude", "-CreationDate", file,
        ]))[0]
        assert abs(tags["GPSLatitude"] - 37.7749) < 1e-5
        assert abs(tags["GPSLongitude"] + 122.4194) < 1e-5
        if name == VIDEO:
            assert tags["CreationDate"] == "2024:03:15 21:15:02-04:00"
        else:
            assert tags["DateTimeOriginal"] == "2024:03:15 21:15:00"
            assert tags["OffsetTimeOriginal"] == "-04:00"

    def audio(path):
        return sp.check_output(["ffmpeg", "-v", "error", "-i", path, "-map", "0:a:0",
                                "-c:a", "copy", "-f", "adts", "pipe:1"])

    assert audio(folder / "rotate.mp4") == audio(output / VIDEO)


def check_history_matching(folder, call):
    # Plain ZIP times round both photos to :00. The extended fields disambiguate
    # them. One has two identical history rows and another copy the next day.
    stamps = ["2024-03-17 01:15:00", "2024-03-16 01:15:01", "2024-03-16 01:15:00"]
    rows = [{"Date": stamp + " UTC", "Media Type": "Image", "Location": "0, 0"}
            for stamp in [*stamps, stamps[-1], "2024-03-18 01:15:00"]]
    content = BytesIO()
    with ZipFile(content, "w") as z:
        z.writestr("json/memories_history.json", json.dumps({"Saved Media": rows}))
        for stamp, media_id in zip(stamps, ["first", "other", "first"]):
            clock = time.strptime(stamp, "%Y-%m-%d %H:%M:%S")
            entry = ZipInfo(f"memories/{stamp[:10]}_{media_id}-main.jpg", clock[:6])
            entry.extra = struct.pack("<HHBI", 0x5455, 5, 1, calendar.timegm(clock))
            z.writestr(entry, (folder / "blue.jpg").read_bytes())
    session = call("upload", content.getvalue(), {"Content-Type": "application/zip"})
    sid = json.loads(session)["sessionId"]
    stats = json.loads(call("analyze", json.dumps({"sessionId": sid}).encode(), {"Content-Type": "application/json"}))
    assert stats["totalMemories"] == 2 and stats["remote"] == 0
    notes = " ".join(stats["warnings"])
    assert "2 extra entries" in notes and "1 history entry" in notes and "no clear" not in notes
    call(f"process?sessionId={sid}&limit=2&timezone=UTC")
    with ZipFile(BytesIO(call("download?sessionId=" + sid))) as z:
        assert sorted(z.namelist()) == ["2024-03-16_01-15-00.jpg", "2024-03-16_01-15-01.jpg"]
        for name in z.namelist():
            tags = json.loads(sp.check_output(["exiftool", "-j", "-GPSLatitude", "-GPSLongitude",
                                                "-DateTimeOriginal", "-"], input=z.read(name)))[0]
            assert "GPSLatitude" not in tags and "GPSLongitude" not in tags
            assert tags["DateTimeOriginal"] == "2024:03:16 " + name[11:19].replace("-", ":")


def check(app, folder):
    fixtures(folder)
    sp.run(["codesign", "--verify", "--strict", "--deep", app], check=True)
    # Read and run the delivered files from a different path, with no developer
    # tools, project directory, personal configuration or internet access.
    copy = folder / "Fresh copy Ω" / "iwantmysnaps.app"
    sp.run(["ditto", app, copy], check=True)
    resources = copy / "Contents/Resources"
    helpers = copy / "Contents/Helpers"
    work = folder / ("iwantmysnaps-" + str(uuid4()))
    output = folder / "Restored – 日本語"
    output.mkdir()
    work.mkdir(mode=0o700)
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    token = secrets.token_hex(32)
    env = dict(HOME=str(work), TMPDIR=str(work), LANG="en_US.UTF-8", PATH="/usr/bin:/bin:/usr/sbin:/sbin",
               PORT=str(port), HOSTNAME="127.0.0.1", IWANT_DESKTOP_TOKEN=token, NEXT_TELEMETRY_DISABLED="1",
               IWANT_STATS_DIR=str(folder / "preferences"),
               IWANT_EXIFTOOL_PATH=str(resources / "exiftool/bin/exiftool"),
               FFMPEG_PATH=str(helpers / "ffmpeg"), FFPROBE_PATH=str(helpers / "ffprobe"))
    forbidden = ["/usr/local", "/opt/homebrew", str(PROJECT), str(Path.home() / ".nvm"), str(Path.home() / ".bun")]
    deny = " ".join("(subpath " + json.dumps(p) + ")" for p in forbidden)
    profile = f"(version 1) (allow default) (deny network-outbound) (deny file-read* {deny})"
    cmd = ["/usr/bin/sandbox-exec", "-p", profile, helpers / "node", "--import", "./lifetime.mjs", "server.js"]
    proc = sp.Popen(cmd, env=env, cwd=resources / "web", stdin=sp.PIPE, start_new_session=True)
    base = f"http://127.0.0.1:{port}/api/"
    client = build_opener(ProxyHandler({}))

    def call(route, data=None, headers=None, auth=True, status=200):
        h = {"Cookie": "iwant=" + token} if auth else {}
        req = Request(base + route if route else f"http://127.0.0.1:{port}/", data, {**h, **(headers or {})})
        try:
            response = client.open(req, timeout=40)
        except HTTPError as error:
            response = error
        with response:
            assert response.code == status, (route.split("?")[0], response.code)
            return response.read()

    try:
        for _ in range(180):
            assert proc.poll() is None, "Packaged processor stopped during startup"
            try:
                assert call("desktop", auth=False) == hashlib.sha256(token.encode()).hexdigest().encode()
                break
            except URLError:
                time.sleep(.08)
        else:
            raise RuntimeError("Startup timed out")
        call("download", auth=False, status=403)
        call("stats", b"{}", auth=False, status=403)
        reporting = b"Sends basic usage and restore stats" in call("")
        if reporting:
            for _ in range(2):
                call("stats", b'{"opened":true}', {"Content-Type": "application/json",
                     "Origin": f"http://127.0.0.1:{port}"}, status=204)
        call("process", headers={"Origin": "https://example.invalid"}, status=403)
        check_history_matching(folder, call)
        sid = ""
        for name in ["second.zip", "first.zip"]:
            part = call("upload", (folder / name).read_bytes(),
                        {"Content-Type": "application/zip", "X-Session-Id": sid})
            sid = json.loads(part)["sessionId"]
        body = json.dumps({"sessionId": sid}).encode()
        stats = json.loads(call("analyze", body, {"Content-Type": "application/json"}))
        assert stats["totalMemories"] == 2 and stats["remote"] == 0 and not stats["warnings"], stats
        query = "process?sessionId=" + sid + "&timezone=America%2FNew_York&saveLocal=true&concurrency=1"
        call(query, status=409)
        (work / "exportsnaps" / sid / "destination").write_text(str(output))
        events = [json.loads(line[6:]) for line in call(query).splitlines() if line.startswith(b"data: ")]
        result = events[-1]
        assert result["type"] == "complete" and result["photos"] == result["videos"] == 1, result
        assert not (result["errors"] or result["warnings"] or result["localFailures"]), result
        archive = call("download?sessionId=" + sid)
        if reporting:
            # The sandbox blocks delivery. A repeated open and restore queue two reports.
            with sqlite3.connect(folder / "preferences" / "usage.sqlite") as db:
                pending = db.execute("SELECT result,bucket,first FROM outbox ORDER BY rowid").fetchall()
                assert pending == [("opened", "0", 0), ("complete", "1-9", 1)], pending
        else:
            assert not (folder / "preferences").exists(), "Unexpected reporting in local build"
    finally:
        proc.stdin.close()  # simulate abrupt loss of the window
        try:
            proc.wait(timeout=6)
        except sp.TimeoutExpired:
            os.killpg(proc.pid, signal.SIGKILL)
            proc.wait()
            raise
    assert not (work / "exportsnaps").exists(), "Temporary uploads left behind"
    sp.run(["codesign", "--verify", "--strict", "--deep", copy], check=True)
    verify_output(folder, output, archive)
    print("PASS extended ZIP times, repeated entries, blank GPS, offline split ZIP, access checks, "
          "folder and ZIP equality, caption on every frame, "
          "audio, dates, GPS, shutdown and unchanged app signature")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("app", nargs="?", default=PROJECT / "build/mac/iwantmysnaps.app", type=Path)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="iws-check-", dir="/private/tmp") as temp:
        check(args.app.resolve(), Path(temp))


if __name__ == "__main__":
    main()
