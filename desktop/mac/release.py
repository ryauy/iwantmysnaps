"""Sign a disk image and staple both Apple tickets. Does not publish anything."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import plistlib
import subprocess as sp
import sys
import tempfile

HERE = Path(__file__).resolve().parent
PROJECT = HERE.parents[1]


def run(*args):
    sp.run(args, check=True)


def validate_app(app, identity):
    info = plistlib.loads((app / "Contents/Info.plist").read_bytes())
    if info.get("CFBundleIdentifier") != "com.ryauy.iwantmysnaps":
        raise ValueError("Select a built iwantmysnaps.app")
    run("codesign", "--verify", "--strict", "--deep", app)
    details = sp.check_output(["codesign", "-dvv", app], stderr=sp.STDOUT, text=True).splitlines()
    if not identity.startswith("Developer ID Application: ") or "Authority=" + identity not in details:
        raise ValueError("The app needs to be signed with the selected Developer ID")


def notarize(file, profile):
    args = ["--keychain-profile", profile, "--output-format", "json"]
    receipt = json.loads(sp.check_output(["xcrun", "notarytool", "submit", file, *args]))
    job = receipt["id"]
    print("Apple submission", job, flush=True)
    result = json.loads(sp.check_output(["xcrun", "notarytool", "wait", job, *args]))
    if result["status"] != "Accepted":
        raise RuntimeError(f"Apple returned {result['status']} for {job}. Inspect with xcrun notarytool log.")


def staple(app):
    run("xcrun", "stapler", "staple", app)
    run("xcrun", "stapler", "validate", app)


def disk_image(app, dmg, identity, work):
    validate_app(app, identity)
    run("xcrun", "stapler", "validate", app)
    run("spctl", "--assess", "--type", "execute", "-vv", app)
    stage = work / "image"
    stage.mkdir()
    run("ditto", app, stage / app.name)
    (stage / "Applications").symlink_to("/Applications", target_is_directory=True)
    run("hdiutil", "create", "-fs", "HFS+", "-format", "UDZO", "-imagekey", "zlib-level=9",
        "-volname", "iwantmysnaps", "-srcfolder", stage, dmg)
    run("codesign", "--timestamp", "--sign", identity, dmg)
    run("codesign", "--verify", "--strict", dmg)


def verify(dmg, identity, work):
    run("codesign", "--verify", "--strict", dmg)
    run("xcrun", "stapler", "validate", dmg)
    run("spctl", "--assess", "--type", "open", "--context", "context:primary-signature", "-vv", dmg)
    mount = work / "mounted"
    mount.mkdir()
    run("hdiutil", "attach", "-nobrowse", "-readonly", "-mountpoint", mount, dmg)
    try:
        if (mount / "Applications").readlink() != Path("/Applications"):
            raise ValueError("Missing Applications shortcut")
        app = mount / "iwantmysnaps.app"
        validate_app(app, identity)
        run("xcrun", "stapler", "validate", app)
        run("spctl", "--assess", "--type", "execute", "-vv", app)
        run(sys.executable, "-IB", HERE / "check.py", app)
    finally:
        run("hdiutil", "detach", mount)
    print("SHA-256", hashlib.sha256(dmg.read_bytes()).hexdigest(), dmg)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("app", nargs="?", default=PROJECT / "build/mac/iwantmysnaps.app", type=Path)
    args = parser.parse_args()
    identity, profile = os.environ.get("SIGNING_IDENTITY"), os.environ.get("NOTARY_PROFILE")
    if not identity or not profile:
        parser.error("Set SIGNING_IDENTITY and NOTARY_PROFILE explicitly.")
    app = args.app.resolve()
    dmg = app.with_suffix(".dmg")
    if dmg.exists() or app.name != "iwantmysnaps.app":
        parser.error("Use a new build directory containing iwantmysnaps.app and no previous disk image.")
    validate_app(app, identity)
    run(sys.executable, "-IB", HERE / "check.py", app)
    with tempfile.TemporaryDirectory(prefix="iws-release-", dir="/private/tmp") as tmp:
        work = Path(tmp)
        archive = work / "iwantmysnaps.zip"
        run("ditto", "--keepParent", "--sequesterRsrc", "-c", "-k", app, archive)
        notarize(archive, profile)
        staple(app)
        disk_image(app, dmg, identity, work)
        notarize(dmg, profile)
        staple(dmg)
        verify(dmg, identity, work)


if __name__ == "__main__":
    main()
